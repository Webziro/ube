/**
 * Secure CLI script to seed an Administrator account in MongoDB.
 * Usage:
 *   node scripts/seed-admin.mjs admin@ube.ng "StrongAdminPass1!" "+2348000000000" "Ube Super Admin"
 *
 * Admins can NEVER be created via the public /api/auth/register endpoint.
 */
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';

// Load .env.local if present
const envPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
        const match = line.match(/^([^#=]+)=(.*)$/);
        if (match) {
            const key = match[1].trim();
            const val = match[2].trim().replace(/^["']|["']$/g, '');
            if (!process.env[key]) process.env[key] = val;
        }
    }
}

const [, , emailArg, passwordArg, phoneArg, nameArg] = process.argv;
if (!emailArg || !passwordArg) {
    console.error('Usage: node scripts/seed-admin.mjs <email> <password> [phone] [fullName]');
    process.exit(1);
}

const uri = process.env.MONGODB_URI;
if (!uri) {
    console.error('MONGODB_URI is not set in environment or .env.local');
    process.exit(1);
}

async function run() {
    await mongoose.connect(uri);
    const passwordHash = await bcrypt.hash(passwordArg, 12);
    const email = emailArg.toLowerCase().trim();
    const phone = (phoneArg || `+234800${Date.now().toString().slice(-7)}`).trim();
    const fullName = nameArg || 'Ube Administrator';

    const users = mongoose.connection.collection('users');
    const existing = await users.findOne({ email });

    if (existing) {
        await users.updateOne(
            { email },
            { $set: { role: 'admin', passwordHash, isSuspended: false, isVerified: true, updatedAt: new Date() } }
        );
        console.log(`Updated existing user ${email} to role='admin'.`);
    } else {
        await users.insertOne({
            id: `usr_admin_${Date.now()}`,
            fullName,
            email,
            phone,
            passwordHash,
            role: 'admin',
            rating: 5.0,
            ratingCount: 0,
            totalTrips: 0,
            isVerified: true,
            isSuspended: false,
            driverStatus: 'NONE',
            walletBalance: 0,
            earnings: 0,
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        console.log(`Created new admin account: ${email}`);
    }

    await mongoose.disconnect();
}

run().catch((err) => {
    console.error('Failed to seed admin:', err);
    process.exit(1);
});
