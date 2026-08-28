export {};

const baseUrl = process.env.SERVICE_URL ?? "http://localhost:3000";

async function post(path: string, body: object) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(result));
  return result;
}

const tenant = await post("/tenants/onboard", { tenant_id: "academy-42", tenant_name: "Northfield Academy" });
const access = await post("/chat/token", { tenant_id: "academy-42", learner_id: "learner-7" });
const announcement = await post("/admin/announcement", { tenant_id: "academy-42", text: "The live review starts at 14:00." });
console.log(JSON.stringify({ tenant, access: { ...access, token: "issued" }, announcement }, null, 2));
