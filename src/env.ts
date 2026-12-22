import { defineEnvVars } from '@sveltejs/kit/env';

/**
 * The environment variables the app reads, through `$app/env/private` and `$app/env/public`. None is
 * `static`, so each is read when the server starts and never compiled into a bundle (security
 * standard §4). All are optional here: the code that uses each one decides what a missing value means
 * (feedback answers 503, the Mongo connection fails with the driver's message).
 */
const optional = { schema: (input: string | undefined) => input };

export const variables = defineEnvVars({
    // MongoDB. Plain `MONGO_*` first; the `VITE_MONGO_*` spellings are still read until Netlify and
    // `.env` are renamed (see src/db/mongo.server.ts).
    MONGO_USERNAME: optional,
    MONGO_PASSWORD: optional,
    MONGO_DB_CLUSTER_NAME: optional,
    MONGO_DB_HOST: optional,
    MONGO_DB_DB_NAME: optional,
    VITE_MONGO_USERNAME: optional,
    VITE_MONGO_PASSWORD: optional,
    VITE_MONGO_DB_CLUSTER_NAME: optional,
    VITE_MONGO_DB_HOST: optional,
    VITE_MONGO_DB_DB_NAME: optional,

    // Feedback emails (README "Feedback emails").
    RESEND_API_KEY: optional,
    FEEDBACK_EMAIL: optional,
    FEEDBACK_FROM_EMAIL: optional,
    TURNSTILE_SECRET_KEY: optional,
    PUBLIC_TURNSTILE_SITE_KEY: { ...optional, public: true },

    // Bearer token for /api/homepage/refresh.
    HOMEPAGE_REFRESH_TOKEN: optional,
});
