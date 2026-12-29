import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		// Tests run outside the app: they use a stand-in for the parts of @ragstone/api they touch.
		alias: {
			"@ragstone/api": fileURLToPath(new URL("../../test/api-stub.ts", import.meta.url)),
		},
	},
	test: {
		include: ["test/**/*.test.ts"],
	},
});
