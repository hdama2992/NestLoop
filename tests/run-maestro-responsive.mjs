import { existsSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const maestro = process.env.MAESTRO_BIN ?? "maestro";
const configuredJavaHome = process.env.JAVA_HOME;
const javaHome =
  configuredJavaHome && existsSync(configuredJavaHome)
    ? configuredJavaHome
    : "/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home";
const sizes = (
  process.env.MAESTRO_SCREEN_SIZES ??
  "320x568,375x667,390x844,430x932,768x1024,1440x900"
).split(",");
const flows = [
  ".maestro/seeker-search.yaml",
  ".maestro/poster-validation.yaml",
  ".maestro/returning-user.yaml",
];

mkdirSync("tmp/maestro-responsive", { recursive: true });

const failures = [];
for (const size of sizes) {
  for (const flow of flows) {
    const flowName = flow.split("/").at(-1).replace(".yaml", "");
    const output = `tmp/maestro-responsive/${flowName}-${size}.xml`;
    const result = spawnSync(
      maestro,
      [
        "test",
        "--headless",
        "--screen-size",
        size,
        "--format",
        "JUNIT",
        "--output",
        output,
        flow,
      ],
      {
        env: { ...process.env, JAVA_HOME: javaHome },
        encoding: "utf8",
        stdio: "inherit",
      },
    );
    if (result.status !== 0) failures.push(`${flowName}@${size}`);
  }
}

if (failures.length) {
  console.error(`Maestro failures: ${failures.join(", ")}`);
  process.exitCode = 1;
} else {
  console.log(`Maestro passed ${sizes.length * flows.length} responsive runs.`);
}
