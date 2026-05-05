
-- Forum: categories, threads, replies, votes, reports

CREATE TABLE public.forum_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.forum_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anyone reads categories" ON public.forum_categories FOR SELECT USING (true);
CREATE POLICY "super admins manage categories" ON public.forum_categories FOR ALL TO authenticated
  USING (is_super_admin(auth.uid())) WITH CHECK (is_super_admin(auth.uid()));

CREATE TABLE public.forum_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.forum_categories(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 200),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 20000),
  pinned boolean NOT NULL DEFAULT false,
  locked boolean NOT NULL DEFAULT false,
  hidden boolean NOT NULL DEFAULT false,
  reply_count int NOT NULL DEFAULT 0,
  score int NOT NULL DEFAULT 0,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_threads_cat ON public.forum_threads(category_id, last_activity_at DESC);
ALTER TABLE public.forum_threads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read threads" ON public.forum_threads FOR SELECT TO authenticated
  USING (NOT hidden OR has_staff_role(auth.uid()) OR user_id = auth.uid());
CREATE POLICY "auth create threads" ON public.forum_threads FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "owner edits thread" ON public.forum_threads FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "owner deletes thread" ON public.forum_threads FOR DELETE TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "staff manage threads" ON public.forum_threads FOR ALL TO authenticated
  USING (has_staff_role(auth.uid())) WITH CHECK (has_staff_role(auth.uid()));

CREATE TABLE public.forum_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.forum_threads(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 20000),
  hidden boolean NOT NULL DEFAULT false,
  score int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_replies_thread ON public.forum_replies(thread_id, created_at);
ALTER TABLE public.forum_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read replies" ON public.forum_replies FOR SELECT TO authenticated
  USING (NOT hidden OR has_staff_role(auth.uid()) OR user_id = auth.uid());
CREATE POLICY "auth create replies" ON public.forum_replies FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "owner edits reply" ON public.forum_replies FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "owner deletes reply" ON public.forum_replies FOR DELETE TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "staff manage replies" ON public.forum_replies FOR ALL TO authenticated
  USING (has_staff_role(auth.uid())) WITH CHECK (has_staff_role(auth.uid()));

CREATE TABLE public.forum_votes (
  user_id uuid NOT NULL,
  target_type text NOT NULL CHECK (target_type IN ('thread','reply')),
  target_id uuid NOT NULL,
  value smallint NOT NULL CHECK (value IN (-1, 1)),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, target_type, target_id)
);
ALTER TABLE public.forum_votes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read votes" ON public.forum_votes FOR SELECT TO authenticated USING (true);
CREATE POLICY "user manages own vote" ON public.forum_votes FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.forum_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL,
  target_type text NOT NULL CHECK (target_type IN ('thread','reply')),
  target_id uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.forum_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "user creates report" ON public.forum_reports FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = reporter_id);
CREATE POLICY "user reads own reports" ON public.forum_reports FOR SELECT TO authenticated
  USING (auth.uid() = reporter_id);
CREATE POLICY "staff read all reports" ON public.forum_reports FOR SELECT TO authenticated
  USING (has_staff_role(auth.uid()));
CREATE POLICY "staff update reports" ON public.forum_reports FOR UPDATE TO authenticated
  USING (has_staff_role(auth.uid())) WITH CHECK (has_staff_role(auth.uid()));

-- Trigger: maintain reply_count + last_activity_at
CREATE OR REPLACE FUNCTION public.bump_thread_on_reply()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.forum_threads
       SET reply_count = reply_count + 1, last_activity_at = now(), updated_at = now()
     WHERE id = NEW.thread_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.forum_threads
       SET reply_count = GREATEST(reply_count - 1, 0), updated_at = now()
     WHERE id = OLD.thread_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_replies_count AFTER INSERT OR DELETE ON public.forum_replies
FOR EACH ROW EXECUTE FUNCTION public.bump_thread_on_reply();

-- Trigger: recompute score when votes change
CREATE OR REPLACE FUNCTION public.recompute_forum_score()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t text; tid uuid; s int;
BEGIN
  IF TG_OP = 'DELETE' THEN t := OLD.target_type; tid := OLD.target_id;
  ELSE t := NEW.target_type; tid := NEW.target_id; END IF;
  SELECT COALESCE(SUM(value), 0) INTO s FROM public.forum_votes WHERE target_type = t AND target_id = tid;
  IF t = 'thread' THEN UPDATE public.forum_threads SET score = s WHERE id = tid;
  ELSE UPDATE public.forum_replies SET score = s WHERE id = tid; END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_votes_score AFTER INSERT OR UPDATE OR DELETE ON public.forum_votes
FOR EACH ROW EXECUTE FUNCTION public.recompute_forum_score();

CREATE TRIGGER trg_threads_updated BEFORE UPDATE ON public.forum_threads
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_replies_updated BEFORE UPDATE ON public.forum_replies
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.forum_threads;
ALTER PUBLICATION supabase_realtime ADD TABLE public.forum_replies;
ALTER PUBLICATION supabase_realtime ADD TABLE public.forum_votes;

-- Seed default categories
INSERT INTO public.forum_categories (slug, name, description, sort_order) VALUES
  ('help',      'help',           'Get help with the platform, SDK, and API', 1),
  ('coding',    'coding',         'Discuss code, share snippets, ask for review', 2),
  ('security',  'security',       'Securing code, hardening apps, anti-abuse', 3),
  ('showcase',  'showcase',       'Show off what you built with Sentinel', 4),
  ('announcements', 'announcements', 'Platform news from staff', 5);
