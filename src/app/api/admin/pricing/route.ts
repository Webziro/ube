import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { verifyCsrfRequest } from '@/lib/csrf';
import { connectToDatabase } from '@/lib/mongodb';
import { PricingRuleModel } from '@/models/PricingRule';
import { CITY_PRICING_CONFIGS } from '@/constants/pricing';
import { VehicleTier } from '@/types/ride';

const TIERS: VehicleTier[] = ['Ube Go', 'Ube Comfort', 'Ube Exec', 'Ube XL'];
const CITIES: ('Lagos' | 'Abuja')[] = ['Lagos', 'Abuja'];

export async function GET() {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const conn = await connectToDatabase();
    if (!conn) {
        return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
    }

    const dbRules = await PricingRuleModel.find().lean();
    const ruleMap = new Map(dbRules.map((r) => [`${r.city}:${r.tier}`, r]));

    const rules = CITIES.flatMap((city) =>
        TIERS.map((tier) => {
            const existing = ruleMap.get(`${city}:${tier}`);
            if (existing) return existing;
            const def = CITY_PRICING_CONFIGS[city][tier];
            return {
                city,
                tier,
                baseFare: def.baseFare,
                perKmRate: def.perKmRate,
                perMinRate: def.perMinRate,
                minFare: def.minFare,
                surgeMultiplier: 1.0,
                commissionPercent: 20,
            };
        })
    );

    return NextResponse.json({ success: true, rules });
}

export async function PUT(request: Request) {
    const csrfOk = await verifyCsrfRequest(request);
    if (!csrfOk) {
        return NextResponse.json({ success: false, message: 'Invalid CSRF token' }, { status: 403 });
    }

    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    try {
        const body = await request.json();
        const { city, tier, baseFare, perKmRate, perMinRate, minFare, surgeMultiplier, commissionPercent } = body;

        if (!CITIES.includes(city) || !TIERS.includes(tier)) {
            return NextResponse.json({ success: false, message: 'Invalid city or tier.' }, { status: 400 });
        }

        const conn = await connectToDatabase();
        if (!conn) {
            return NextResponse.json({ success: false, message: 'Database unavailable' }, { status: 503 });
        }

        const updated = await PricingRuleModel.findOneAndUpdate(
            { city, tier },
            {
                $set: {
                    baseFare: Math.max(0, Number(baseFare) || 0),
                    perKmRate: Math.max(0, Number(perKmRate) || 0),
                    perMinRate: Math.max(0, Number(perMinRate) || 0),
                    minFare: Math.max(0, Number(minFare) || 0),
                    surgeMultiplier: Math.min(5, Math.max(1, Number(surgeMultiplier) || 1)),
                    commissionPercent: Math.min(50, Math.max(0, Number(commissionPercent) || 20)),
                    updatedBy: auth.session.userId,
                },
            },
            { upsert: true, new: true }
        ).lean();

        return NextResponse.json({ success: true, message: 'Pricing rule saved.', rule: updated });
    } catch (error: any) {
        return NextResponse.json(
            { success: false, message: error.message || 'Failed to save pricing rule' },
            { status: 500 }
        );
    }
}
