import { dev } from '$app/env';
import * as env from '$app/env/private';
import { type RequestHandler } from '@sveltejs/kit';
import {
    parseFeedback,
    resendConfig,
    sendFeedbackEmail,
    turnstileSecret,
    verifyTurnstileToken,
} from '#lib/server/feedback.ts';

/** Takes a bug report or change request from the sidenav's feedback dialog and emails it on. */
export const POST: RequestHandler = async ({ request, getClientAddress }) => {
    const body = await request.json().catch(() => null);
    const parsed = parseFeedback(body);
    if (!parsed.ok) return Response.json({ success: false, message: parsed.message }, { status: 400 });

    const config = resendConfig(env);
    const secret = turnstileSecret(env, dev);
    if (!config || !secret) {
        return Response.json({ success: false, message: 'Feedback isn’t set up on the server yet.' }, { status: 503 });
    }

    // The Turnstile check in the dialog, so a script can't post here directly.
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    if (!token)
        return Response.json({ success: false, message: 'The verification check is missing.' }, { status: 400 });
    const verified = await verifyTurnstileToken(secret, token, getClientAddress());
    if (!verified.ok) {
        return Response.json(
            {
                success: false,
                message: 'The verification check failed. Please try again.',
                details: verified.errorCodes,
            },
            { status: 400 },
        );
    }

    const result = await sendFeedbackEmail(config, parsed.feedback, request.headers.get('user-agent') ?? '');
    if (!result.ok) return Response.json({ success: false, message: result.message }, { status: 502 });

    return Response.json({ success: true });
};
