import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { connectToDatabase } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { TransactionModel } from '@/models/Transaction';

export async function POST(request: Request) {
    try {
        const secretKey = process.env.PAYSTACK_SECRET_KEY;
        const signature = request.headers.get('x-paystack-signature');

        // Unconditionally enforce signature verification (never bypass)
        if (!secretKey || !signature) {
            return NextResponse.json(
                { success: false, message: 'Unauthorized webhook request' },
                { status: 401 }
            );
        }

        const bodyText = await request.text();
        const expectedHash = crypto
            .createHmac('sha512', secretKey)
            .update(bodyText)
            .digest('hex');

        const sigBuf = Buffer.from(signature, 'utf8');
        const expBuf = Buffer.from(expectedHash, 'utf8');
        if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
            return NextResponse.json(
                { success: false, message: 'Invalid Paystack signature' },
                { status: 401 }
            );
        }

        const event = JSON.parse(bodyText);

        if (event.event === 'charge.success' && event.data) {
            const data = event.data;
            const amountInNaira = Math.round((Number(data.amount) || 0) / 100);
            const reference = String(data.reference || '');
            const customerEmail = String(data.customer?.email || '').toLowerCase().trim();

            if (!reference || amountInNaira <= 0 || !customerEmail) {
                return NextResponse.json({ status: 'ignored' }, { status: 200 });
            }

            const conn = await connectToDatabase();
            if (!conn) {
                return NextResponse.json(
                    { success: false, message: 'Database unavailable' },
                    { status: 503 }
                );
            }

            // Idempotency check: skip if this Paystack reference was already processed
            const existingTx = await TransactionModel.findOne({ reference });
            if (existingTx) {
                return NextResponse.json({ status: 'already_processed' }, { status: 200 });
            }

            const user = await UserModel.findOne({ email: customerEmail });
            if (!user) {
                return NextResponse.json({ status: 'user_not_found' }, { status: 200 });
            }

            // Record immutable transaction first (unique index protects against concurrent replays)
            await TransactionModel.create({
                id: `tx_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
                userId: user.id,
                type: 'CREDIT',
                category: 'TOPUP',
                amount: amountInNaira,
                currency: data.currency || 'NGN',
                reference,
                description: 'Paystack Wallet Top-Up (Verified Webhook)',
                status: 'SUCCESS',
                metadata: { channel: data.channel, gatewayResponse: data.gateway_response },
            });

            await UserModel.updateOne(
                { id: user.id },
                { $inc: { walletBalance: amountInNaira } }
            );
        }

        return NextResponse.json({ status: 'success' }, { status: 200 });
    } catch (error: any) {
        if (error?.code === 11000) {
            return NextResponse.json({ status: 'already_processed' }, { status: 200 });
        }
        console.error('Paystack webhook error:', error);
        return NextResponse.json(
            { success: false, message: 'Webhook handler error' },
            { status: 500 }
        );
    }
}
