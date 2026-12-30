-- Loads the app's word lists into duel.words. Run it once on a new Supabase project, and again
-- after the lists change, with the new commit, version and checksums.
--
-- The database downloads both files itself, from one fixed commit of this public repository. If
-- anything is off, the checks at the end undo everything.
begin;

create extension if not exists http with schema extensions;
select extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '20000');

do $$
declare
  v_folder text := 'https://raw.githubusercontent.com/barangan-b/wordfish/'
    || '4b7aa43421544dec69ae4363825feb6cc79c6bd9/src/data/';
  v_allowed jsonb := (extensions.http_get(v_folder || 'allowed_guesses.json')).content::jsonb;
  v_answers jsonb := (extensions.http_get(v_folder || 'answers.json')).content::jsonb;
  v_all text;
  v_answer text;
begin
  delete from duel.words w where not v_allowed ? w.word;
  insert into duel.words (word, is_answer)
  select word, v_answers ? word from jsonb_array_elements_text(v_allowed) as word
  on conflict (word) do update set is_answer = excluded.is_answer;
  update duel.settings set list_version = 'b595696e' where only_row;

  -- Checksums of the words in alphabetical order, joined by commas.
  select md5(string_agg(word, ',' order by word collate "C")),
    md5(string_agg(word, ',' order by word collate "C") filter (where is_answer))
  into v_all, v_answer
  from duel.words;
  if v_all is distinct from 'ba9b238830ad3ec339fb9376f9694a23'
    or v_answer is distinct from 'e719fca99a2eb5933d05267c1ab329e2' then
    raise exception 'The word lists are not the expected ones: % and %', v_all, v_answer;
  end if;
end
$$;

-- Only needed for the download.
drop extension http;
commit;
