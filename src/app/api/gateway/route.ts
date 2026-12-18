import { NextResponse } from 'next/server';
import { rideServerManager } from '@/lib/rideStateServer';
import { getAuthSessionFromRequest } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
    // Require authenticated session before opening SSE stream (prevents leaking ride/PIN data)
    const session = await getAuthSessionFromRequest();
    if (!session) {
        return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const encoder = new TextEncoder();

    const isRelevantToUser = (ride: any): boolean => {
        if (!ride) return false;
        if (session.role === 'admin') return true;
        if (ride.passengerId === session.userId || ride.driverId === session.userId) return true;
        if (session.role === 'driver' && ride.status === 'SEARCHING') return true;
        return false;
    };

    const stream = new ReadableStream({
        start(controller) {
            const currentRide = rideServerManager.getActiveRide();
            const initialEvent = `data: ${JSON.stringify({
                event: 'CONNECTED',
                timestamp: new Date().toISOString(),
                activeRide: isRelevantToUser(currentRide) ? currentRide : null,
            })}\n\n`;
            controller.enqueue(encoder.encode(initialEvent));

            const unsubscribe = rideServerManager.subscribe((data) => {
                if (data.event === 'RIDE_CANCELLED' || isRelevantToUser(data.payload)) {
                    const sseFormatted = `data: ${JSON.stringify(data)}\n\n`;
                    controller.enqueue(encoder.encode(sseFormatted));
                }
            });

            const pingInterval = setInterval(() => {
                try {
                    controller.enqueue(encoder.encode(`: ping\n\n`));
                } catch {
                    clearInterval(pingInterval);
                }
            }, 15000);

            request.signal.addEventListener('abort', () => {
                clearInterval(pingInterval);
                unsubscribe();
                try {
                    controller.close();
                } catch {
                    // Already closed
                }
            });
        },
    });

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
        },
    });
}
