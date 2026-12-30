/** For developing, tests and Vercel's previews. The keys here are meant to be public. */
const DEV = {
  url: 'https://nwpjuhkjqyfvzssiqpxb.supabase.co',
  key: 'sb_publishable_Ns7EiA04Rc7866_WrdA_VA_AoKc0cyS',
};

/** For real players. */
const PROD = {
  url: 'https://vsdzdtbjdiulqtccvoqt.supabase.co',
  key: 'sb_publishable_3CCe6Hj0Sp9nGzaiLVDRgg_9e_-zwdL',
};

/** The Supabase project that duels run on. Only the live site, which Vercel marks, uses the real one. */
export const DUEL_PROJECT = import.meta.env.VITE_VERCEL_ENV === 'production' ? PROD : DEV;
