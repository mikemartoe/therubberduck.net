// Add this to the existing trd-monitor scheduled handler.
// Add a service binding TRD_VAULT -> trd-preview-subscriber-vault,
// and the same REMINDER_SWEEP_SECRET secret on both Workers.
// Run once an hour without creating another cron trigger.
//
// if (env.TRD_VAULT && env.REMINDER_SWEEP_SECRET && ev.cron === "*/10 * * * *" && new Date(ev.scheduledTime).getUTCMinutes() < 10) {
//   ctx.waitUntil(env.TRD_VAULT.fetch("https://trd-preview-subscriber-vault.therubberduck.workers.dev/api/vault/internal/reminders", {
//     method: "POST",
//     headers: { "authorization": "Bearer " + env.REMINDER_SWEEP_SECRET, "content-type": "application/json" },
//     body: "{}"
//   }).then(r => { if (!r.ok) console.error("Vault reminder check failed", r.status); })
//     .catch(e => console.error("Vault reminder check failed", e && e.message)));
// }
