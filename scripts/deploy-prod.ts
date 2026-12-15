/**
 * Thin shim — logic lives in `@tonatiuh19/gomez-deploy`.
 * Prefer: `npm run deploy:prod` → `gomez-deploy`
 */
import { runDeployCli } from "@tonatiuh19/gomez-deploy";

runDeployCli(process.argv.slice(2)).catch((error) => {
  console.error(
    `\n❌ Deploy aborted: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
