import { defineEnvVars } from '@sveltejs/kit/env';

// @migration-task Review dynamic environment variables. They accept missing values (`undefined`), add stricter validation where a value is required.
export const variables = defineEnvVars({
    HOMEPAGE_REFRESH_TOKEN: { schema: (input) => input },
    PUBLIC_TURNSTILE_SITE_KEY: { public: true, schema: (input) => input },
});
