import { loadEnvConfig } from "@next/env";
import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";
import { aiClient, aiConfiguration, aiFailure } from "../lib/ai-server";

// No env values, raw exceptions, or provider bodies are printed.
async function main() {
  loadEnvConfig(process.cwd());
  const config = aiConfiguration();
  if (!config.apiKey) {
    console.error(
      "Missing required server setting: OPENAI_API_KEY. Set it in .env.local or the deployment's runtime environment and restart/redeploy.",
    );
    process.exitCode = 1;
  } else {
    try {
      const result = await aiClient().responses.parse({
        model: config.model,
        store: false,
        max_output_tokens: 1000,
        input:
          "Return ready=true as a connectivity and structured-output check.",
        text: {
          format: zodTextFormat(
            z.object({ ready: z.boolean() }),
            "configuration_check",
          ),
        },
      });
      if (result.status !== "completed" || result.output_parsed?.ready !== true)
        throw new Error("Incomplete configuration check");
      console.log(
        "Responses API and Structured Outputs check passed for the configured model. This does not evaluate assessment quality.",
      );
    } catch (error) {
      await aiFailure("plan", error);
      console.error(
        "Configuration check failed. Use the safe diagnostic category above and docs/VALIDATION.md to investigate in the deployment environment.",
      );
      process.exitCode = 1;
    }
  }
}
void main();
