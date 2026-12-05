import { defineEnvVars } from '@sveltejs/kit/env';

// Runtime environment (all optional: the app falls back to defaults or turns the
// feature off when one is missing). Values are never logged.
export const variables = defineEnvVars({
	DATABASE_URL: { schema: (input) => input },
	BACKUP_DIR: { schema: (input) => input },
	BACKUP_RETENTION: { schema: (input) => input },
	BACKUP_HOUR: { schema: (input) => input },
	WAHOO_CLIENT_ID: { schema: (input) => input },
	WAHOO_CLIENT_SECRET: { schema: (input) => input },
	WAHOO_TOKEN_FILE: { schema: (input) => input },
	ORIGIN: { schema: (input) => input },
	WAHOO_REDIRECT_URI: { schema: (input) => input },
	SUPERVISOR_TOKEN: { schema: (input) => input },
	HASSIO_TOKEN: { schema: (input) => input },
	HA_URL: { schema: (input) => input },
	HA_TOKEN: { schema: (input) => input },
	ANTHROPIC_API_KEY: { schema: (input) => input }
});
