import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
const env = Object.fromEntries(readFileSync('/home/dennis/Projects/ISMS/.env.test','utf8').split('\n').filter(l=>/^[A-Z_]+=/.test(l)).map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1).replace(/^["']|["']$/g,'')]));
export async function demoInit() {
  const pw = readFileSync(process.env.HOME+'/denso-secrets/test/demo-shop-login.txt','utf8').match(/^password: (.+)$/m)[1];
  const sb = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email: 'delivered+denso-demo@resend.dev', password: pw });
  if (error) throw error;
  const key = `sb-${new URL(env.SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
  const store = { [key]: JSON.stringify(data.session), isms_terms_accepted: 'true', kkm_terms_accepted: 'true', 'isms-onboarding-completed': 'true' };
  return `(() => { const s = ${JSON.stringify(store)}; for (const k in s) if (localStorage.getItem(k) === null) localStorage.setItem(k, s[k]); })()`;
}
