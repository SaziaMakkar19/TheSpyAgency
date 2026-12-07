const fs = require("fs");
const env = {};
for (const l of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const i = l.indexOf("=");
  if (i > 0) env[l.slice(0, i).trim()] = l.slice(i + 1).trim();
}
(async () => {
  const { createClient } = require("@supabase/supabase-js");
  const s = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const { data: links, error } = await s
    .from("landing_links")
    .select("token, listing_no, user_id, clicks, created_at");
  console.log("err:", error ? error.message : "none");
  console.log("total links:", (links || []).length);
  for (const l of links || []) console.log(JSON.stringify(l));
})();
