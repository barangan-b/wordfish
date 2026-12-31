/** For developing, tests and Vercel's previews. The keys here are meant to be public. */
const DEV = {
  url: 'https://nwpjuhkjqyfvzssiqpxb.supabase.co',
  key: 'sb_publishable_Ns7EiA04Rc7866_WrdA_VA_AoKc0cyS',
  /** Cloudflare's own key for testing, which lets everyone pass. */
  captchaKey: '1x00000000000000000000AA',
};

/** For real players. */
const PROD = {
  url: 'https://vsdzdtbjdiulqtccvoqt.supabase.co',
  key: 'sb_publishable_3CCe6Hj0Sp9nGzaiLVDRgg_9e_-zwdL',
  /** Still to be made at Cloudflare. New guests can't sign in without it. */
  captchaKey: '',
};

/** The Supabase project that duels run on. Only the live site, which Vercel marks, uses the real one. */
export const DUEL_PROJECT = import.meta.env.VITE_VERCEL_ENV === 'production' ? PROD : DEV;
