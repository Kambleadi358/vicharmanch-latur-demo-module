CREATE OR REPLACE FUNCTION public.reopen_archive_year(_year text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_count integer;
  result jsonb := '{}'::jsonb;
  actor_email text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF _year IS NULL OR length(pg_catalog.btrim(_year)) = 0 THEN
    RAISE EXCEPTION 'year required';
  END IF;

  UPDATE public.households SET is_archived = false, archived_year = NULL WHERE is_archived = true AND archived_year = _year;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  result := result || pg_catalog.jsonb_build_object('households', v_count);

  UPDATE public.household_members SET is_archived = false, archived_year = NULL WHERE is_archived = true AND archived_year = _year;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  result := result || pg_catalog.jsonb_build_object('household_members', v_count);

  UPDATE public.donation_payments SET is_archived = false, archived_year = NULL WHERE is_archived = true AND archived_year = _year;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  result := result || pg_catalog.jsonb_build_object('donation_payments', v_count);

  UPDATE public.programs SET is_archived = false, archived_year = NULL WHERE is_archived = true AND archived_year = _year;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  result := result || pg_catalog.jsonb_build_object('programs', v_count);

  UPDATE public.participants SET is_archived = false, archived_year = NULL WHERE is_archived = true AND archived_year = _year;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  result := result || pg_catalog.jsonb_build_object('participants', v_count);

  UPDATE public.prize_allocations SET is_archived = false, archived_year = NULL WHERE is_archived = true AND archived_year = _year;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  result := result || pg_catalog.jsonb_build_object('prize_allocations', v_count);

  UPDATE public.quiz_sessions SET is_archived = false, archived_year = NULL WHERE is_archived = true AND archived_year = _year;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  result := result || pg_catalog.jsonb_build_object('quiz_sessions', v_count);

  UPDATE public.notices SET is_archived = false, archived_year = NULL WHERE is_archived = true AND archived_year = _year;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  result := result || pg_catalog.jsonb_build_object('notices', v_count);

  UPDATE public.competition_entries SET is_archived = false, archived_year = NULL WHERE is_archived = true AND archived_year = _year;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  result := result || pg_catalog.jsonb_build_object('competition_entries', v_count);

  UPDATE public.account_expenses SET is_archived = false, archived_year = NULL WHERE is_archived = true AND archived_year = _year;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  result := result || pg_catalog.jsonb_build_object('account_expenses', v_count);

  UPDATE public.ledger_expenses SET is_archived = false, archived_year = NULL WHERE is_archived = true AND archived_year = _year;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  result := result || pg_catalog.jsonb_build_object('ledger_expenses', v_count);

  actor_email := auth.jwt() ->> 'email';
  INSERT INTO public.admin_activity_logs (actor_user_id, actor_email, action, entity_type, entity_id, details)
  VALUES (auth.uid(), actor_email, 'reopen_archive_year', 'archives', _year, result);
  RETURN result;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.reopen_archive_year(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reopen_archive_year(text) TO authenticated, service_role;

DROP POLICY IF EXISTS "Anyone can view questions" ON public.quiz_questions;
CREATE OR REPLACE VIEW public.published_quiz_answer_key WITH (security_barrier = true) AS
SELECT q.id, q.question, q.option_a, q.option_b, q.option_c, q.option_d, q.correct_answer, q.display_order
FROM public.quiz_questions AS q
WHERE EXISTS (
  SELECT 1 FROM public.quiz_config AS c
  WHERE c.status = 'COMPLETED' AND c.publish_answer_key IS TRUE
);
GRANT SELECT ON public.published_quiz_answer_key TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Anyone can insert cheating logs" ON public.quiz_cheating_logs;

DROP POLICY IF EXISTS "Anyone can submit suggestions" ON public.suggestions;
CREATE POLICY "Public can submit valid suggestions"
ON public.suggestions FOR INSERT TO anon, authenticated
WITH CHECK (
  length(pg_catalog.btrim(name)) BETWEEN 1 AND 100
  AND (mobile IS NULL OR mobile ~ '^[0-9]{10,15}$')
  AND length(pg_catalog.btrim(message)) BETWEEN 5 AND 2000
  AND category IN ('suggestion'::public.suggestion_category, 'complaint'::public.suggestion_category, 'feedback'::public.suggestion_category, 'other'::public.suggestion_category)
  AND is_anonymous IS FALSE
  AND status = 'new'::public.suggestion_status
  AND admin_response IS NULL
  AND resolved_at IS NULL
  AND is_archived IS FALSE
  AND archived_year IS NULL
);

DROP POLICY IF EXISTS "Anyone can register a push token" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Anyone can update their own token heartbeat" ON public.push_subscriptions;
CREATE POLICY "Public can register valid device tokens"
ON public.push_subscriptions FOR INSERT TO anon, authenticated
WITH CHECK (
  length(pg_catalog.btrim(token)) BETWEEN 80 AND 4096
  AND length(pg_catalog.btrim(device_fingerprint)) BETWEEN 1 AND 128
  AND platform IN ('android', 'ios', 'web')
  AND (user_agent IS NULL OR length(user_agent) <= 1024)
);

DROP POLICY IF EXISTS "Public can view donations" ON public.home_donations;
DROP POLICY IF EXISTS "Public can view homes" ON public.homes;

DROP POLICY IF EXISTS "Anyone can register as participant" ON public.participants;
CREATE POLICY "Public can register active household members in open competitions"
ON public.participants FOR INSERT TO anon, authenticated
WITH CHECK (
  length(pg_catalog.btrim(name)) BETWEEN 2 AND 100
  AND category IN ('chota', 'motha', 'khula')
  AND is_archived IS FALSE
  AND archived_year IS NULL
  AND household_member_id IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.competitions AS c
    JOIN public.programs AS p ON p.id = c.program_id
    WHERE c.id = participants.competition_id
      AND c.status = 'OPEN'
      AND c.is_visible IS TRUE
      AND p.is_archived IS FALSE
      AND p.is_visible IS DISTINCT FROM FALSE
  )
  AND EXISTS (
    SELECT 1
    FROM public.household_members AS m
    JOIN public.households AS h ON h.id = m.household_id
    WHERE m.id = participants.household_member_id
      AND m.name = participants.name
      AND m.is_archived IS FALSE
      AND h.is_archived IS FALSE
  )
);

DROP POLICY IF EXISTS "Public can view entries" ON public.competition_entries;
CREATE OR REPLACE VIEW public.public_competition_entries WITH (security_barrier = true) AS
SELECT e.id, e.competition_id, e.entry_code, e.category, e.image_url, e.created_at
FROM public.competition_entries AS e
JOIN public.competitions AS c ON c.id = e.competition_id
JOIN public.programs AS p ON p.id = c.program_id
WHERE e.is_archived IS FALSE
  AND c.is_visible IS TRUE
  AND p.is_archived IS FALSE
  AND p.is_visible IS DISTINCT FROM FALSE;
GRANT SELECT ON public.public_competition_entries TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "Anyone can vote" ON public.public_votes;
DROP POLICY IF EXISTS "Public read vote choices" ON public.public_votes;
