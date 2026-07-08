import { callModel } from "./gateway";

async function main() {
  const response = await callModel({
    messages: [
      { role: "system", content: "You are a helpful assistant." },
      { role: "user", content: "Say hello in one short sentence." },
    ],
    userId: "test-user-1",
    traceLabel: "gateway-smoke-test",
  });

  console.log("--- RAW RESPONSE ---");
  console.log(JSON.stringify(response, null, 2));
}

main().catch((err) => {
  console.error("❌ Test başarısız:", err);
});