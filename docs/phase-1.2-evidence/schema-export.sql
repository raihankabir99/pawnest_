-- PawNest disposable staging schema export (PostgreSQL 17.12)
-- Generated: 2026-12-16T12:29:51.550Z
-- NOT a pg_dump; reconstructed from catalogs for evidence.

-- TABLE public.activity_log (RLS=true)
CREATE TABLE public.activity_log (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  actor_id uuid,
  actor_label text NOT NULL DEFAULT ''::text,
  action text NOT NULL,
  target_type text NOT NULL DEFAULT ''::text,
  target_id text NOT NULL DEFAULT ''::text,
  detail text NOT NULL DEFAULT ''::text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.activity_log ADD CONSTRAINT activity_log_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.activity_log ADD CONSTRAINT activity_log_pkey PRIMARY KEY (id);
CREATE INDEX activity_log_actor_idx ON public.activity_log USING btree (actor_id);
CREATE INDEX activity_log_created_idx ON public.activity_log USING btree (created_at DESC);
CREATE UNIQUE INDEX activity_log_pkey ON public.activity_log USING btree (id);

-- TABLE public.bot_conversations (RLS=true)
CREATE TABLE public.bot_conversations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  session_key text NOT NULL,
  page_path text,
  needs_human boolean NOT NULL DEFAULT false,
  resolved boolean NOT NULL DEFAULT false,
  summary text
);
ALTER TABLE public.bot_conversations ADD CONSTRAINT bot_conversations_page_path_check CHECK (((page_path IS NULL) OR (char_length(page_path) <= 200)));
ALTER TABLE public.bot_conversations ADD CONSTRAINT bot_conversations_pkey PRIMARY KEY (id);
ALTER TABLE public.bot_conversations ADD CONSTRAINT bot_conversations_session_key_check CHECK (((char_length(session_key) >= 1) AND (char_length(session_key) <= 120)));
ALTER TABLE public.bot_conversations ADD CONSTRAINT bot_conversations_session_key_key UNIQUE (session_key);
ALTER TABLE public.bot_conversations ADD CONSTRAINT bot_conversations_summary_check CHECK (((summary IS NULL) OR (char_length(summary) <= 500)));
CREATE UNIQUE INDEX bot_conversations_pkey ON public.bot_conversations USING btree (id);
CREATE UNIQUE INDEX bot_conversations_session_key_key ON public.bot_conversations USING btree (session_key);

-- TABLE public.bot_messages (RLS=true)
CREATE TABLE public.bot_messages (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  sender text NOT NULL,
  text text NOT NULL,
  meta_json jsonb NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.bot_messages ADD CONSTRAINT bot_messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES bot_conversations(id) ON DELETE CASCADE;
ALTER TABLE public.bot_messages ADD CONSTRAINT bot_messages_pkey PRIMARY KEY (id);
ALTER TABLE public.bot_messages ADD CONSTRAINT bot_messages_sender_check CHECK ((sender = ANY (ARRAY['user'::text, 'bot'::text, 'system'::text])));
ALTER TABLE public.bot_messages ADD CONSTRAINT bot_messages_text_check CHECK (((char_length(text) >= 1) AND (char_length(text) <= 4000)));
CREATE INDEX bot_messages_conversation_idx ON public.bot_messages USING btree (conversation_id, created_at);
CREATE INDEX bot_messages_meta_id_idx ON public.bot_messages USING btree (conversation_id, ((meta_json ->> 'id'::text)));
CREATE UNIQUE INDEX bot_messages_pkey ON public.bot_messages USING btree (id);

-- TABLE public.bot_misses (RLS=true)
CREATE TABLE public.bot_misses (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  last_seen_at timestamp with time zone NOT NULL DEFAULT now(),
  token_key text NOT NULL,
  query text NOT NULL,
  page_path text,
  ask_count integer NOT NULL DEFAULT 1,
  resolved boolean NOT NULL DEFAULT false
);
ALTER TABLE public.bot_misses ADD CONSTRAINT bot_misses_ask_count_check CHECK ((ask_count > 0));
ALTER TABLE public.bot_misses ADD CONSTRAINT bot_misses_page_path_check CHECK (((page_path IS NULL) OR (char_length(page_path) <= 200)));
ALTER TABLE public.bot_misses ADD CONSTRAINT bot_misses_pkey PRIMARY KEY (id);
ALTER TABLE public.bot_misses ADD CONSTRAINT bot_misses_query_check CHECK (((char_length(query) >= 1) AND (char_length(query) <= 500)));
ALTER TABLE public.bot_misses ADD CONSTRAINT bot_misses_token_key_check CHECK (((char_length(token_key) >= 1) AND (char_length(token_key) <= 160)));
CREATE INDEX bot_misses_last_seen_idx ON public.bot_misses USING btree (last_seen_at DESC);
CREATE UNIQUE INDEX bot_misses_pkey ON public.bot_misses USING btree (id);
CREATE INDEX bot_misses_token_key_idx ON public.bot_misses USING btree (token_key);
CREATE UNIQUE INDEX bot_misses_token_key_unique ON public.bot_misses USING btree (token_key);
CREATE INDEX bot_misses_unresolved_last_seen_idx ON public.bot_misses USING btree (resolved, last_seen_at DESC);

-- TABLE public.care_articles (RLS=true)
CREATE TABLE public.care_articles (
  id text NOT NULL,
  slug text NOT NULL,
  title_en text NOT NULL,
  title_ar text,
  excerpt_en text NOT NULL DEFAULT ''::text,
  excerpt_ar text,
  category_en text NOT NULL DEFAULT 'Care'::text,
  category_ar text,
  read_minutes integer NOT NULL DEFAULT 5,
  hero text NOT NULL DEFAULT ''::text,
  sections_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  takeaways_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  related_bird_ids ARRAY NOT NULL DEFAULT '{}'::text[],
  related_product_ids ARRAY NOT NULL DEFAULT '{}'::text[],
  status text NOT NULL DEFAULT 'draft'::text,
  published_at date,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.care_articles ADD CONSTRAINT care_articles_pkey PRIMARY KEY (id);
ALTER TABLE public.care_articles ADD CONSTRAINT care_articles_read_minutes_check CHECK (((read_minutes >= 1) AND (read_minutes <= 120)));
ALTER TABLE public.care_articles ADD CONSTRAINT care_articles_slug_key UNIQUE (slug);
ALTER TABLE public.care_articles ADD CONSTRAINT care_articles_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text])));
ALTER TABLE public.care_articles ADD CONSTRAINT care_articles_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX care_articles_pkey ON public.care_articles USING btree (id);
CREATE UNIQUE INDEX care_articles_slug_key ON public.care_articles USING btree (slug);
CREATE INDEX care_articles_status_idx ON public.care_articles USING btree (status, published_at DESC);

-- TABLE public.categories (RLS=true)
CREATE TABLE public.categories (
  id text NOT NULL,
  slug text NOT NULL,
  parent_id text,
  name_en text NOT NULL,
  name_ar text,
  description_en text,
  description_ar text,
  image_url text,
  seo_title_en text,
  seo_title_ar text,
  seo_description_en text,
  seo_description_ar text,
  visible boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  archived_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.categories ADD CONSTRAINT categories_check CHECK (((parent_id IS NULL) OR (parent_id <> id)));
ALTER TABLE public.categories ADD CONSTRAINT categories_description_ar_check CHECK (((description_ar IS NULL) OR (char_length(description_ar) <= 4000)));
ALTER TABLE public.categories ADD CONSTRAINT categories_description_en_check CHECK (((description_en IS NULL) OR (char_length(description_en) <= 4000)));
ALTER TABLE public.categories ADD CONSTRAINT categories_id_check CHECK (((id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'::text) AND ((char_length(id) >= 2) AND (char_length(id) <= 80))));
ALTER TABLE public.categories ADD CONSTRAINT categories_image_url_check CHECK (((image_url IS NULL) OR (char_length(image_url) <= 500)));
ALTER TABLE public.categories ADD CONSTRAINT categories_name_ar_check CHECK (((name_ar IS NULL) OR (char_length(btrim(name_ar)) <= 160)));
ALTER TABLE public.categories ADD CONSTRAINT categories_name_en_check CHECK (((char_length(btrim(name_en)) >= 1) AND (char_length(btrim(name_en)) <= 160)));
ALTER TABLE public.categories ADD CONSTRAINT categories_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE RESTRICT;
ALTER TABLE public.categories ADD CONSTRAINT categories_pkey PRIMARY KEY (id);
ALTER TABLE public.categories ADD CONSTRAINT categories_seo_description_ar_check CHECK (((seo_description_ar IS NULL) OR (char_length(seo_description_ar) <= 500)));
ALTER TABLE public.categories ADD CONSTRAINT categories_seo_description_en_check CHECK (((seo_description_en IS NULL) OR (char_length(seo_description_en) <= 500)));
ALTER TABLE public.categories ADD CONSTRAINT categories_seo_title_ar_check CHECK (((seo_title_ar IS NULL) OR (char_length(seo_title_ar) <= 200)));
ALTER TABLE public.categories ADD CONSTRAINT categories_seo_title_en_check CHECK (((seo_title_en IS NULL) OR (char_length(seo_title_en) <= 200)));
ALTER TABLE public.categories ADD CONSTRAINT categories_slug_check CHECK (((slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'::text) AND ((char_length(slug) >= 2) AND (char_length(slug) <= 80))));
ALTER TABLE public.categories ADD CONSTRAINT categories_slug_key UNIQUE (slug);
CREATE INDEX categories_parent_idx ON public.categories USING btree (parent_id);
CREATE UNIQUE INDEX categories_pkey ON public.categories USING btree (id);
CREATE UNIQUE INDEX categories_slug_key ON public.categories USING btree (slug);
CREATE INDEX categories_visible_sort_idx ON public.categories USING btree (visible, sort_order);

-- TABLE public.delivery_zones (RLS=true)
CREATE TABLE public.delivery_zones (
  id text NOT NULL,
  fee numeric NOT NULL DEFAULT 0,
  free_over numeric NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.delivery_zones ADD CONSTRAINT delivery_zones_fee_check CHECK ((fee >= (0)::numeric));
ALTER TABLE public.delivery_zones ADD CONSTRAINT delivery_zones_free_over_check CHECK ((free_over >= (0)::numeric));
ALTER TABLE public.delivery_zones ADD CONSTRAINT delivery_zones_pkey PRIMARY KEY (id);
CREATE UNIQUE INDEX delivery_zones_pkey ON public.delivery_zones USING btree (id);

-- TABLE public.faq_entries (RLS=true)
CREATE TABLE public.faq_entries (
  id text NOT NULL,
  question_en text NOT NULL,
  question_ar text,
  answer_en text NOT NULL,
  answer_ar text,
  sort_order integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft'::text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.faq_entries ADD CONSTRAINT faq_entries_pkey PRIMARY KEY (id);
ALTER TABLE public.faq_entries ADD CONSTRAINT faq_entries_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text])));
ALTER TABLE public.faq_entries ADD CONSTRAINT faq_entries_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE INDEX faq_entries_order_idx ON public.faq_entries USING btree (status, sort_order);
CREATE UNIQUE INDEX faq_entries_pkey ON public.faq_entries USING btree (id);

-- TABLE public.follow_up_requests (RLS=true)
CREATE TABLE public.follow_up_requests (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  name text NOT NULL,
  phone text NOT NULL,
  channel text NOT NULL DEFAULT 'whatsapp'::text,
  consent boolean NOT NULL DEFAULT false,
  reference_code text
);
ALTER TABLE public.follow_up_requests ADD CONSTRAINT follow_up_requests_channel_check CHECK ((channel = ANY (ARRAY['whatsapp'::text, 'call'::text])));
ALTER TABLE public.follow_up_requests ADD CONSTRAINT follow_up_requests_consent_check CHECK (consent);
ALTER TABLE public.follow_up_requests ADD CONSTRAINT follow_up_requests_name_check CHECK (((char_length(btrim(name)) >= 2) AND (char_length(btrim(name)) <= 120)));
ALTER TABLE public.follow_up_requests ADD CONSTRAINT follow_up_requests_phone_check CHECK ((phone ~ '^\+?[0-9]{9,15}$'::text));
ALTER TABLE public.follow_up_requests ADD CONSTRAINT follow_up_requests_pkey PRIMARY KEY (id);
ALTER TABLE public.follow_up_requests ADD CONSTRAINT follow_up_requests_reference_code_check CHECK (((reference_code IS NULL) OR (char_length(reference_code) <= 40)));
CREATE UNIQUE INDEX follow_up_requests_pkey ON public.follow_up_requests USING btree (id);

-- TABLE public.inquiries (RLS=true)
CREATE TABLE public.inquiries (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  name text NOT NULL,
  phone text NOT NULL,
  email text,
  city text,
  topic text NOT NULL DEFAULT 'general'::text,
  item_ref text,
  preferred_date date,
  message text NOT NULL DEFAULT ''::text,
  status text NOT NULL DEFAULT 'new'::text,
  staff_notes text,
  source_page text
);
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_city_check CHECK (((city IS NULL) OR (char_length(city) <= 80)));
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_email_check CHECK (((email IS NULL) OR (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$'::text)));
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_item_ref_check CHECK (((item_ref IS NULL) OR (char_length(item_ref) <= 120)));
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_message_check CHECK ((char_length(message) <= 4000));
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_name_check CHECK (((char_length(btrim(name)) >= 2) AND (char_length(btrim(name)) <= 120)));
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_phone_check CHECK ((phone ~ '^\+?[0-9]{9,15}$'::text));
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_pkey PRIMARY KEY (id);
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_source_page_check CHECK (((source_page IS NULL) OR (char_length(source_page) <= 200)));
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_staff_notes_check CHECK (((staff_notes IS NULL) OR (char_length(staff_notes) <= 4000)));
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_status_check CHECK ((status = ANY (ARRAY['new'::text, 'contacted'::text, 'closed'::text])));
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_topic_check CHECK ((topic = ANY (ARRAY['bird'::text, 'product'::text, 'visit'::text, 'habitat'::text, 'general'::text])));
CREATE INDEX inquiries_created_at_idx ON public.inquiries USING btree (created_at DESC);
CREATE UNIQUE INDEX inquiries_pkey ON public.inquiries USING btree (id);

-- TABLE public.inventory (RLS=true)
CREATE TABLE public.inventory (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  product_id text NOT NULL,
  variant_id uuid,
  quantity integer NOT NULL DEFAULT 0,
  low_stock_threshold integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.inventory ADD CONSTRAINT inventory_low_stock_threshold_check CHECK ((low_stock_threshold >= 0));
ALTER TABLE public.inventory ADD CONSTRAINT inventory_pkey PRIMARY KEY (id);
ALTER TABLE public.inventory ADD CONSTRAINT inventory_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT;
ALTER TABLE public.inventory ADD CONSTRAINT inventory_quantity_check CHECK ((quantity >= 0));
ALTER TABLE public.inventory ADD CONSTRAINT inventory_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX inventory_pkey ON public.inventory USING btree (id);
CREATE INDEX inventory_product_idx ON public.inventory USING btree (product_id);
CREATE UNIQUE INDEX inventory_product_level_uidx ON public.inventory USING btree (product_id) WHERE (variant_id IS NULL);
CREATE UNIQUE INDEX inventory_variant_level_uidx ON public.inventory USING btree (variant_id) WHERE (variant_id IS NOT NULL);

-- TABLE public.kb_entries (RLS=true)
CREATE TABLE public.kb_entries (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  category text NOT NULL DEFAULT 'General'::text,
  question text NOT NULL,
  answer text NOT NULL,
  keywords_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0
);
ALTER TABLE public.kb_entries ADD CONSTRAINT kb_entries_answer_check CHECK (((char_length(answer) >= 4) AND (char_length(answer) <= 6000)));
ALTER TABLE public.kb_entries ADD CONSTRAINT kb_entries_category_check CHECK ((category = ANY (ARRAY['Birds'::text, 'Habitats'::text, 'Orders'::text, 'Visits'::text, 'Care'::text, 'General'::text])));
ALTER TABLE public.kb_entries ADD CONSTRAINT kb_entries_pkey PRIMARY KEY (id);
ALTER TABLE public.kb_entries ADD CONSTRAINT kb_entries_question_check CHECK (((char_length(question) >= 4) AND (char_length(question) <= 300)));
ALTER TABLE public.kb_entries ADD CONSTRAINT kb_entries_question_key UNIQUE (question);
CREATE INDEX kb_entries_active_sort_idx ON public.kb_entries USING btree (active, sort_order);
CREATE UNIQUE INDEX kb_entries_pkey ON public.kb_entries USING btree (id);
CREATE UNIQUE INDEX kb_entries_question_key ON public.kb_entries USING btree (question);

-- TABLE public.mascot_config (RLS=true)
CREATE TABLE public.mascot_config (
  id text NOT NULL,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  home_request_at timestamp with time zone,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.mascot_config ADD CONSTRAINT mascot_config_id_check CHECK ((id = 'global'::text));
ALTER TABLE public.mascot_config ADD CONSTRAINT mascot_config_pkey PRIMARY KEY (id);
ALTER TABLE public.mascot_config ADD CONSTRAINT mascot_config_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX mascot_config_pkey ON public.mascot_config USING btree (id);

-- TABLE public.newsletter_campaigns (RLS=true)
CREATE TABLE public.newsletter_campaigns (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  title text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  kind text NOT NULL DEFAULT 'general'::text,
  status text NOT NULL DEFAULT 'draft'::text,
  audience_count integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  provider text,
  error text,
  sent_at timestamp with time zone,
  created_by uuid
);
ALTER TABLE public.newsletter_campaigns ADD CONSTRAINT newsletter_campaigns_body_check CHECK (((char_length(btrim(body)) >= 10) AND (char_length(btrim(body)) <= 20000)));
ALTER TABLE public.newsletter_campaigns ADD CONSTRAINT newsletter_campaigns_kind_check CHECK ((kind = ANY (ARRAY['product'::text, 'offer'::text, 'journal'::text, 'general'::text])));
ALTER TABLE public.newsletter_campaigns ADD CONSTRAINT newsletter_campaigns_pkey PRIMARY KEY (id);
ALTER TABLE public.newsletter_campaigns ADD CONSTRAINT newsletter_campaigns_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'sending'::text, 'sent'::text, 'failed'::text, 'partial'::text])));
ALTER TABLE public.newsletter_campaigns ADD CONSTRAINT newsletter_campaigns_subject_check CHECK (((char_length(btrim(subject)) >= 2) AND (char_length(btrim(subject)) <= 160)));
ALTER TABLE public.newsletter_campaigns ADD CONSTRAINT newsletter_campaigns_title_check CHECK (((char_length(btrim(title)) >= 2) AND (char_length(btrim(title)) <= 120)));
CREATE UNIQUE INDEX newsletter_campaigns_pkey ON public.newsletter_campaigns USING btree (id);

-- TABLE public.newsletter_deliveries (RLS=true)
CREATE TABLE public.newsletter_deliveries (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  campaign_id uuid NOT NULL,
  email text NOT NULL,
  status text NOT NULL,
  error text
);
ALTER TABLE public.newsletter_deliveries ADD CONSTRAINT newsletter_deliveries_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES newsletter_campaigns(id) ON DELETE CASCADE;
ALTER TABLE public.newsletter_deliveries ADD CONSTRAINT newsletter_deliveries_pkey PRIMARY KEY (id);
ALTER TABLE public.newsletter_deliveries ADD CONSTRAINT newsletter_deliveries_status_check CHECK ((status = ANY (ARRAY['sent'::text, 'failed'::text, 'suppressed'::text])));
CREATE INDEX newsletter_deliveries_campaign_idx ON public.newsletter_deliveries USING btree (campaign_id, created_at DESC);
CREATE UNIQUE INDEX newsletter_deliveries_pkey ON public.newsletter_deliveries USING btree (id);

-- TABLE public.newsletter_events (RLS=true)
CREATE TABLE public.newsletter_events (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  email text NOT NULL,
  event text NOT NULL,
  source text
);
ALTER TABLE public.newsletter_events ADD CONSTRAINT newsletter_events_event_check CHECK ((event = ANY (ARRAY['subscribed'::text, 'duplicate'::text, 'resubscribed'::text, 'unsubscribed'::text, 'suppressed'::text])));
ALTER TABLE public.newsletter_events ADD CONSTRAINT newsletter_events_pkey PRIMARY KEY (id);
CREATE INDEX newsletter_events_email_idx ON public.newsletter_events USING btree (email, created_at DESC);
CREATE UNIQUE INDEX newsletter_events_pkey ON public.newsletter_events USING btree (id);

-- TABLE public.newsletter_settings (RLS=true)
CREATE TABLE public.newsletter_settings (
  id text NOT NULL DEFAULT 'global'::text,
  popup_enabled boolean NOT NULL DEFAULT true,
  delay_seconds integer NOT NULL DEFAULT 12,
  frequency_days integer NOT NULL DEFAULT 14,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.newsletter_settings ADD CONSTRAINT newsletter_settings_delay_seconds_check CHECK (((delay_seconds >= 3) AND (delay_seconds <= 120)));
ALTER TABLE public.newsletter_settings ADD CONSTRAINT newsletter_settings_frequency_days_check CHECK (((frequency_days >= 1) AND (frequency_days <= 365)));
ALTER TABLE public.newsletter_settings ADD CONSTRAINT newsletter_settings_id_check CHECK ((id = 'global'::text));
ALTER TABLE public.newsletter_settings ADD CONSTRAINT newsletter_settings_pkey PRIMARY KEY (id);
CREATE UNIQUE INDEX newsletter_settings_pkey ON public.newsletter_settings USING btree (id);

-- TABLE public.newsletter_signups (RLS=true)
CREATE TABLE public.newsletter_signups (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  email text NOT NULL,
  source_page text,
  status text NOT NULL DEFAULT 'active'::text,
  consent_at timestamp with time zone NOT NULL DEFAULT now(),
  unsubscribed_at timestamp with time zone,
  unsubscribe_token uuid NOT NULL DEFAULT gen_random_uuid(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.newsletter_signups ADD CONSTRAINT newsletter_signups_email_check CHECK ((email ~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$'::text));
ALTER TABLE public.newsletter_signups ADD CONSTRAINT newsletter_signups_email_key UNIQUE (email);
ALTER TABLE public.newsletter_signups ADD CONSTRAINT newsletter_signups_pkey PRIMARY KEY (id);
ALTER TABLE public.newsletter_signups ADD CONSTRAINT newsletter_signups_source_page_check CHECK (((source_page IS NULL) OR (char_length(source_page) <= 200)));
ALTER TABLE public.newsletter_signups ADD CONSTRAINT newsletter_signups_status_check CHECK ((status = ANY (ARRAY['active'::text, 'unsubscribed'::text])));
CREATE UNIQUE INDEX newsletter_signups_email_key ON public.newsletter_signups USING btree (email);
CREATE UNIQUE INDEX newsletter_signups_pkey ON public.newsletter_signups USING btree (id);
CREATE UNIQUE INDEX newsletter_signups_token_idx ON public.newsletter_signups USING btree (unsubscribe_token);

-- TABLE public.order_draft_lines (RLS=true)
CREATE TABLE public.order_draft_lines (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  line_key text NOT NULL,
  line_type text NOT NULL DEFAULT 'product'::text,
  bundle_id text,
  product_id text,
  variant_id uuid,
  selected_options jsonb NOT NULL DEFAULT '{}'::jsonb,
  quantity integer NOT NULL,
  unit_price numeric NOT NULL,
  regular_price numeric NOT NULL,
  product_name_en text NOT NULL,
  product_name_ar text,
  sku text NOT NULL,
  variant_label_en text,
  variant_label_ar text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.order_draft_lines ADD CONSTRAINT order_draft_lines_bundle_id_check CHECK (((bundle_id IS NULL) OR (char_length(bundle_id) <= 100)));
ALTER TABLE public.order_draft_lines ADD CONSTRAINT order_draft_lines_check CHECK ((((line_type = 'bundle'::text) AND (product_id IS NULL) AND (bundle_id IS NOT NULL)) OR ((line_type = ANY (ARRAY['product'::text, 'bundle_component'::text])) AND (product_id IS NOT NULL))));
ALTER TABLE public.order_draft_lines ADD CONSTRAINT order_draft_lines_line_key_check CHECK (((char_length(line_key) >= 1) AND (char_length(line_key) <= 300)));
ALTER TABLE public.order_draft_lines ADD CONSTRAINT order_draft_lines_line_type_check CHECK ((line_type = ANY (ARRAY['product'::text, 'bundle_component'::text, 'bundle'::text])));
ALTER TABLE public.order_draft_lines ADD CONSTRAINT order_draft_lines_order_id_fkey FOREIGN KEY (order_id) REFERENCES order_drafts(id) ON DELETE CASCADE;
ALTER TABLE public.order_draft_lines ADD CONSTRAINT order_draft_lines_order_id_line_key_key UNIQUE (order_id, line_key);
ALTER TABLE public.order_draft_lines ADD CONSTRAINT order_draft_lines_pkey PRIMARY KEY (id);
ALTER TABLE public.order_draft_lines ADD CONSTRAINT order_draft_lines_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT;
ALTER TABLE public.order_draft_lines ADD CONSTRAINT order_draft_lines_quantity_check CHECK (((quantity >= 1) AND (quantity <= 20)));
ALTER TABLE public.order_draft_lines ADD CONSTRAINT order_draft_lines_regular_price_check CHECK ((regular_price >= (0)::numeric));
ALTER TABLE public.order_draft_lines ADD CONSTRAINT order_draft_lines_selected_options_check CHECK ((jsonb_typeof(selected_options) = 'object'::text));
ALTER TABLE public.order_draft_lines ADD CONSTRAINT order_draft_lines_unit_price_check CHECK ((unit_price >= (0)::numeric));
ALTER TABLE public.order_draft_lines ADD CONSTRAINT order_draft_lines_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX order_draft_lines_order_id_line_key_key ON public.order_draft_lines USING btree (order_id, line_key);
CREATE INDEX order_draft_lines_order_idx ON public.order_draft_lines USING btree (order_id);
CREATE UNIQUE INDEX order_draft_lines_pkey ON public.order_draft_lines USING btree (id);
CREATE INDEX order_draft_lines_product_idx ON public.order_draft_lines USING btree (product_id);

-- TABLE public.order_drafts (RLS=true)
CREATE TABLE public.order_drafts (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  reference_code text NOT NULL,
  customer_name text NOT NULL DEFAULT ''::text,
  customer_phone text,
  delivery_zone text,
  items_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  subtotal numeric NOT NULL DEFAULT 0,
  notes text,
  status text NOT NULL DEFAULT 'draft'::text,
  source_page text,
  fulfilment_method text NOT NULL DEFAULT 'delivery'::text,
  delivery_city text,
  delivery_area text,
  delivery_address text,
  pickup_showroom text,
  pickup_date date,
  pickup_time text,
  delivery_fee numeric NOT NULL DEFAULT 0,
  discount_amount numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  payment_status text NOT NULL DEFAULT 'unpaid'::text,
  paid_at timestamp with time zone,
  paid_by text,
  confirmed_at timestamp with time zone,
  confirmed_by text,
  status_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  promo_code text,
  promo_percent numeric NOT NULL DEFAULT 0,
  eligible_subtotal numeric NOT NULL DEFAULT 0,
  price_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb
);
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_confirmed_by_check CHECK (((confirmed_by IS NULL) OR (char_length(confirmed_by) <= 200)));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_customer_name_check CHECK ((char_length(customer_name) <= 120));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_customer_phone_check CHECK (((customer_phone IS NULL) OR (customer_phone ~ '^\+?[0-9]{9,15}$'::text)));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_delivery_address_check CHECK (((delivery_address IS NULL) OR (char_length(delivery_address) <= 500)));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_delivery_area_check CHECK (((delivery_area IS NULL) OR (char_length(delivery_area) <= 120)));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_delivery_city_check CHECK (((delivery_city IS NULL) OR (char_length(delivery_city) <= 120)));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_delivery_fee_check CHECK ((delivery_fee >= (0)::numeric));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_delivery_zone_check CHECK (((delivery_zone IS NULL) OR (char_length(delivery_zone) <= 120)));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_discount_amount_check CHECK ((discount_amount >= (0)::numeric));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_eligible_subtotal_check CHECK ((eligible_subtotal >= (0)::numeric));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_fulfilment_method_check CHECK ((fulfilment_method = ANY (ARRAY['delivery'::text, 'pickup'::text])));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_notes_check CHECK (((notes IS NULL) OR (char_length(notes) <= 2000)));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_paid_by_check CHECK (((paid_by IS NULL) OR (char_length(paid_by) <= 200)));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_paid_shape CHECK ((((payment_status = 'unpaid'::text) AND (paid_at IS NULL) AND (paid_by IS NULL)) OR ((payment_status = 'paid'::text) AND (paid_at IS NOT NULL)))) NOT VALID;
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_payment_status_check CHECK ((payment_status = ANY (ARRAY['unpaid'::text, 'paid'::text])));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_pickup_showroom_check CHECK (((pickup_showroom IS NULL) OR (char_length(pickup_showroom) <= 200)));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_pickup_time_check CHECK (((pickup_time IS NULL) OR (char_length(pickup_time) <= 40)));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_pkey PRIMARY KEY (id);
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_promo_code_check CHECK (((promo_code IS NULL) OR (char_length(promo_code) <= 24)));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_promo_percent_check CHECK (((promo_percent >= (0)::numeric) AND (promo_percent <= (90)::numeric)));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_reference_code_check CHECK ((reference_code ~ '^(PN|BL)-[0-9]{2}-[0-9]{4}$'::text));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_reference_code_key UNIQUE (reference_code);
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_source_page_check CHECK (((source_page IS NULL) OR (char_length(source_page) <= 200)));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'sent_whatsapp'::text, 'confirmed'::text, 'packed'::text, 'ready_for_pickup'::text, 'shipped'::text, 'delivered'::text, 'cancelled'::text])));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_subtotal_check CHECK ((subtotal >= (0)::numeric));
ALTER TABLE public.order_drafts ADD CONSTRAINT order_drafts_total_check CHECK ((total >= (0)::numeric));
CREATE INDEX order_drafts_created_at_idx ON public.order_drafts USING btree (created_at DESC);
CREATE INDEX order_drafts_fulfilment_idx ON public.order_drafts USING btree (fulfilment_method, created_at DESC);
CREATE INDEX order_drafts_payment_status_idx ON public.order_drafts USING btree (payment_status, created_at DESC);
CREATE UNIQUE INDEX order_drafts_pkey ON public.order_drafts USING btree (id);
CREATE UNIQUE INDEX order_drafts_reference_code_key ON public.order_drafts USING btree (reference_code);

-- TABLE public.order_stock_allocations (RLS=true)
CREATE TABLE public.order_stock_allocations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  order_line_id uuid NOT NULL,
  line_key text NOT NULL,
  product_id text NOT NULL,
  variant_id uuid,
  quantity integer NOT NULL,
  restocked_quantity integer NOT NULL DEFAULT 0,
  unit_price numeric NOT NULL,
  product_name_en text NOT NULL,
  product_name_ar text,
  sku text NOT NULL,
  selected_options jsonb NOT NULL DEFAULT '{}'::jsonb,
  variant_label_en text,
  variant_label_ar text,
  allocation_state text NOT NULL DEFAULT 'deducted'::text,
  allocated_at timestamp with time zone NOT NULL DEFAULT now(),
  released_at timestamp with time zone,
  restocked_at timestamp with time zone
);
ALTER TABLE public.order_stock_allocations ADD CONSTRAINT order_stock_allocations_allocation_state_check CHECK ((allocation_state = ANY (ARRAY['deducted'::text, 'released'::text, 'restocked'::text])));
ALTER TABLE public.order_stock_allocations ADD CONSTRAINT order_stock_allocations_check CHECK (((restocked_quantity >= 0) AND (restocked_quantity <= quantity)));
ALTER TABLE public.order_stock_allocations ADD CONSTRAINT order_stock_allocations_order_id_fkey FOREIGN KEY (order_id) REFERENCES order_drafts(id) ON DELETE RESTRICT;
ALTER TABLE public.order_stock_allocations ADD CONSTRAINT order_stock_allocations_order_id_line_key_key UNIQUE (order_id, line_key);
ALTER TABLE public.order_stock_allocations ADD CONSTRAINT order_stock_allocations_order_line_id_fkey FOREIGN KEY (order_line_id) REFERENCES order_draft_lines(id) ON DELETE RESTRICT;
ALTER TABLE public.order_stock_allocations ADD CONSTRAINT order_stock_allocations_order_line_id_key UNIQUE (order_line_id);
ALTER TABLE public.order_stock_allocations ADD CONSTRAINT order_stock_allocations_pkey PRIMARY KEY (id);
ALTER TABLE public.order_stock_allocations ADD CONSTRAINT order_stock_allocations_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT;
ALTER TABLE public.order_stock_allocations ADD CONSTRAINT order_stock_allocations_quantity_check CHECK (((quantity >= 1) AND (quantity <= 20)));
ALTER TABLE public.order_stock_allocations ADD CONSTRAINT order_stock_allocations_selected_options_check CHECK ((jsonb_typeof(selected_options) = 'object'::text));
ALTER TABLE public.order_stock_allocations ADD CONSTRAINT order_stock_allocations_unit_price_check CHECK ((unit_price >= (0)::numeric));
ALTER TABLE public.order_stock_allocations ADD CONSTRAINT order_stock_allocations_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX order_stock_allocations_order_id_line_key_key ON public.order_stock_allocations USING btree (order_id, line_key);
CREATE INDEX order_stock_allocations_order_idx ON public.order_stock_allocations USING btree (order_id);
CREATE UNIQUE INDEX order_stock_allocations_order_line_id_key ON public.order_stock_allocations USING btree (order_line_id);
CREATE UNIQUE INDEX order_stock_allocations_pkey ON public.order_stock_allocations USING btree (id);
CREATE INDEX order_stock_allocations_product_idx ON public.order_stock_allocations USING btree (product_id, variant_id);

-- TABLE public.product_categories (RLS=true)
CREATE TABLE public.product_categories (
  product_id text NOT NULL,
  category_id text NOT NULL,
  is_primary boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.product_categories ADD CONSTRAINT product_categories_category_id_fkey FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT;
ALTER TABLE public.product_categories ADD CONSTRAINT product_categories_pkey PRIMARY KEY (product_id, category_id);
ALTER TABLE public.product_categories ADD CONSTRAINT product_categories_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
CREATE INDEX product_categories_category_idx ON public.product_categories USING btree (category_id);
CREATE UNIQUE INDEX product_categories_pkey ON public.product_categories USING btree (product_id, category_id);
CREATE UNIQUE INDEX product_categories_primary_uidx ON public.product_categories USING btree (product_id) WHERE is_primary;

-- TABLE public.product_images (RLS=true)
CREATE TABLE public.product_images (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  product_id text NOT NULL,
  url text NOT NULL,
  storage_path text,
  alt_en text,
  alt_ar text,
  sort_order integer NOT NULL DEFAULT 0,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.product_images ADD CONSTRAINT product_images_alt_ar_check CHECK (((alt_ar IS NULL) OR (char_length(alt_ar) <= 200)));
ALTER TABLE public.product_images ADD CONSTRAINT product_images_alt_en_check CHECK (((alt_en IS NULL) OR (char_length(alt_en) <= 200)));
ALTER TABLE public.product_images ADD CONSTRAINT product_images_pkey PRIMARY KEY (id);
ALTER TABLE public.product_images ADD CONSTRAINT product_images_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.product_images ADD CONSTRAINT product_images_storage_path_check CHECK (((storage_path IS NULL) OR (char_length(storage_path) <= 300)));
ALTER TABLE public.product_images ADD CONSTRAINT product_images_url_check CHECK (((char_length(url) >= 1) AND (char_length(url) <= 500)));
CREATE UNIQUE INDEX product_images_pkey ON public.product_images USING btree (id);
CREATE UNIQUE INDEX product_images_primary_uidx ON public.product_images USING btree (product_id) WHERE is_primary;
CREATE INDEX product_images_product_sort_idx ON public.product_images USING btree (product_id, sort_order);

-- TABLE public.product_option_values (RLS=true)
CREATE TABLE public.product_option_values (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  option_id uuid NOT NULL,
  value_code text NOT NULL,
  label_en text NOT NULL,
  label_ar text,
  price_adjustment numeric NOT NULL DEFAULT 0,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.product_option_values ADD CONSTRAINT product_option_values_label_ar_check CHECK (((label_ar IS NULL) OR (char_length(btrim(label_ar)) <= 120)));
ALTER TABLE public.product_option_values ADD CONSTRAINT product_option_values_label_en_check CHECK (((char_length(btrim(label_en)) >= 1) AND (char_length(btrim(label_en)) <= 120)));
ALTER TABLE public.product_option_values ADD CONSTRAINT product_option_values_option_id_fkey FOREIGN KEY (option_id) REFERENCES product_options(id) ON DELETE CASCADE;
ALTER TABLE public.product_option_values ADD CONSTRAINT product_option_values_option_id_value_code_key UNIQUE (option_id, value_code);
ALTER TABLE public.product_option_values ADD CONSTRAINT product_option_values_pkey PRIMARY KEY (id);
ALTER TABLE public.product_option_values ADD CONSTRAINT product_option_values_value_code_check CHECK ((value_code ~ '^[a-z0-9][a-z0-9_-]{0,39}$'::text));
CREATE UNIQUE INDEX product_option_values_option_id_value_code_key ON public.product_option_values USING btree (option_id, value_code);
CREATE UNIQUE INDEX product_option_values_pkey ON public.product_option_values USING btree (id);

-- TABLE public.product_options (RLS=true)
CREATE TABLE public.product_options (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  product_id text NOT NULL,
  option_key text NOT NULL,
  name_en text NOT NULL,
  name_ar text,
  required boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.product_options ADD CONSTRAINT product_options_name_ar_check CHECK (((name_ar IS NULL) OR (char_length(btrim(name_ar)) <= 120)));
ALTER TABLE public.product_options ADD CONSTRAINT product_options_name_en_check CHECK (((char_length(btrim(name_en)) >= 1) AND (char_length(btrim(name_en)) <= 120)));
ALTER TABLE public.product_options ADD CONSTRAINT product_options_option_key_check CHECK ((option_key ~ '^[a-z][a-z0-9_-]{0,39}$'::text));
ALTER TABLE public.product_options ADD CONSTRAINT product_options_pkey PRIMARY KEY (id);
ALTER TABLE public.product_options ADD CONSTRAINT product_options_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.product_options ADD CONSTRAINT product_options_product_id_option_key_key UNIQUE (product_id, option_key);
CREATE UNIQUE INDEX product_options_pkey ON public.product_options USING btree (id);
CREATE UNIQUE INDEX product_options_product_id_option_key_key ON public.product_options USING btree (product_id, option_key);

-- TABLE public.product_prices (RLS=true)
CREATE TABLE public.product_prices (
  product_id text NOT NULL,
  regular_price numeric NOT NULL DEFAULT 0,
  category text,
  percent numeric NOT NULL DEFAULT 0,
  sale_price numeric,
  starts_at timestamp with time zone,
  ends_at timestamp with time zone,
  active boolean NOT NULL DEFAULT false,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.product_prices ADD CONSTRAINT product_prices_check CHECK (((sale_price IS NULL) OR (regular_price = (0)::numeric) OR (sale_price < regular_price)));
ALTER TABLE public.product_prices ADD CONSTRAINT product_prices_check1 CHECK (((starts_at IS NULL) OR (ends_at IS NULL) OR (ends_at > starts_at)));
ALTER TABLE public.product_prices ADD CONSTRAINT product_prices_percent_check CHECK (((percent >= (0)::numeric) AND (percent <= (90)::numeric)));
ALTER TABLE public.product_prices ADD CONSTRAINT product_prices_pkey PRIMARY KEY (product_id);
ALTER TABLE public.product_prices ADD CONSTRAINT product_prices_product_fk FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT;
ALTER TABLE public.product_prices ADD CONSTRAINT product_prices_regular_price_check CHECK ((regular_price >= (0)::numeric));
ALTER TABLE public.product_prices ADD CONSTRAINT product_prices_sale_price_check CHECK (((sale_price IS NULL) OR (sale_price >= (0)::numeric)));
CREATE UNIQUE INDEX product_prices_pkey ON public.product_prices USING btree (product_id);

-- TABLE public.product_questions (RLS=true)
CREATE TABLE public.product_questions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  target_type text NOT NULL,
  target_id text NOT NULL,
  author_name text NOT NULL,
  question text NOT NULL,
  answer text,
  answered_by text,
  answered_at timestamp with time zone,
  status text NOT NULL DEFAULT 'pending'::text
);
ALTER TABLE public.product_questions ADD CONSTRAINT product_questions_answer_check CHECK (((answer IS NULL) OR (char_length(btrim(answer)) <= 2000)));
ALTER TABLE public.product_questions ADD CONSTRAINT product_questions_answered_by_check CHECK (((answered_by IS NULL) OR (char_length(btrim(answered_by)) <= 120)));
ALTER TABLE public.product_questions ADD CONSTRAINT product_questions_author_name_check CHECK (((char_length(btrim(author_name)) >= 2) AND (char_length(btrim(author_name)) <= 80)));
ALTER TABLE public.product_questions ADD CONSTRAINT product_questions_pkey PRIMARY KEY (id);
ALTER TABLE public.product_questions ADD CONSTRAINT product_questions_question_check CHECK (((char_length(btrim(question)) >= 5) AND (char_length(btrim(question)) <= 600)));
ALTER TABLE public.product_questions ADD CONSTRAINT product_questions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'published'::text, 'hidden'::text])));
ALTER TABLE public.product_questions ADD CONSTRAINT product_questions_target_id_check CHECK (((char_length(btrim(target_id)) >= 1) AND (char_length(btrim(target_id)) <= 120)));
ALTER TABLE public.product_questions ADD CONSTRAINT product_questions_target_type_check CHECK ((target_type = ANY (ARRAY['product'::text, 'bird'::text])));
CREATE UNIQUE INDEX product_questions_pkey ON public.product_questions USING btree (id);
CREATE INDEX product_questions_target_status_idx ON public.product_questions USING btree (target_type, target_id, status, created_at DESC);

-- TABLE public.product_reviews (RLS=true)
CREATE TABLE public.product_reviews (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  target_type text NOT NULL,
  target_id text NOT NULL,
  author_name text NOT NULL,
  city text,
  rating smallint NOT NULL,
  body text NOT NULL,
  photo_data text,
  order_reference text,
  verified_purchase boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending'::text,
  staff_note text
);
ALTER TABLE public.product_reviews ADD CONSTRAINT product_reviews_author_name_check CHECK (((char_length(btrim(author_name)) >= 2) AND (char_length(btrim(author_name)) <= 80)));
ALTER TABLE public.product_reviews ADD CONSTRAINT product_reviews_body_check CHECK (((char_length(btrim(body)) >= 10) AND (char_length(btrim(body)) <= 1000)));
ALTER TABLE public.product_reviews ADD CONSTRAINT product_reviews_city_check CHECK (((city IS NULL) OR (char_length(city) <= 60)));
ALTER TABLE public.product_reviews ADD CONSTRAINT product_reviews_order_reference_check CHECK (((order_reference IS NULL) OR (char_length(order_reference) <= 40)));
ALTER TABLE public.product_reviews ADD CONSTRAINT product_reviews_pkey PRIMARY KEY (id);
ALTER TABLE public.product_reviews ADD CONSTRAINT product_reviews_rating_check CHECK (((rating >= 1) AND (rating <= 5)));
ALTER TABLE public.product_reviews ADD CONSTRAINT product_reviews_staff_note_check CHECK (((staff_note IS NULL) OR (char_length(staff_note) <= 400)));
ALTER TABLE public.product_reviews ADD CONSTRAINT product_reviews_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])));
ALTER TABLE public.product_reviews ADD CONSTRAINT product_reviews_target_id_check CHECK (((char_length(btrim(target_id)) >= 1) AND (char_length(btrim(target_id)) <= 120)));
ALTER TABLE public.product_reviews ADD CONSTRAINT product_reviews_target_type_check CHECK ((target_type = ANY (ARRAY['product'::text, 'bird'::text])));
CREATE UNIQUE INDEX product_reviews_pkey ON public.product_reviews USING btree (id);
CREATE INDEX product_reviews_target_status_idx ON public.product_reviews USING btree (target_type, target_id, status, created_at DESC);

-- TABLE public.product_variants (RLS=true)
CREATE TABLE public.product_variants (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  product_id text NOT NULL,
  sku text NOT NULL,
  name_en text,
  name_ar text,
  barcode text,
  option_values jsonb NOT NULL DEFAULT '{}'::jsonb,
  price numeric,
  compare_at_price numeric,
  price_adjustment numeric NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_barcode_check CHECK (((barcode IS NULL) OR ((char_length(barcode) >= 4) AND (char_length(barcode) <= 64))));
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_check CHECK (((compare_at_price IS NULL) OR (price IS NULL) OR (compare_at_price >= price)));
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_check1 CHECK (((price IS NULL) OR (price_adjustment = (0)::numeric)));
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_compare_at_price_check CHECK (((compare_at_price IS NULL) OR (compare_at_price >= (0)::numeric)));
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_name_ar_check CHECK (((name_ar IS NULL) OR (char_length(name_ar) <= 160)));
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_name_en_check CHECK (((name_en IS NULL) OR (char_length(name_en) <= 160)));
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_option_values_check CHECK ((jsonb_typeof(option_values) = 'object'::text));
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_pkey PRIMARY KEY (id);
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_price_check CHECK (((price IS NULL) OR (price >= (0)::numeric)));
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT;
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_product_id_option_values_key UNIQUE (product_id, option_values);
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_sku_check CHECK ((sku ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$'::text));
CREATE UNIQUE INDEX product_variants_barcode_uidx ON public.product_variants USING btree (barcode) WHERE (barcode IS NOT NULL);
CREATE UNIQUE INDEX product_variants_pkey ON public.product_variants USING btree (id);
CREATE UNIQUE INDEX product_variants_product_id_option_values_key ON public.product_variants USING btree (product_id, option_values);
CREATE INDEX product_variants_product_idx ON public.product_variants USING btree (product_id, active, sort_order);
CREATE UNIQUE INDEX product_variants_sku_ci_uidx ON public.product_variants USING btree (upper(sku));

-- TABLE public.products (RLS=true)
CREATE TABLE public.products (
  id text NOT NULL,
  slug text NOT NULL,
  sku text NOT NULL,
  name_en text NOT NULL,
  name_ar text,
  short_description_en text,
  short_description_ar text,
  description_en text,
  description_ar text,
  brand text,
  product_type text,
  regular_price numeric NOT NULL DEFAULT 0,
  compare_at_price numeric,
  status text NOT NULL DEFAULT 'draft'::text,
  archived_at timestamp with time zone,
  featured boolean NOT NULL DEFAULT false,
  curated boolean NOT NULL DEFAULT false,
  inventory_tracking_mode text NOT NULL DEFAULT 'product'::text,
  seo_title_en text,
  seo_title_ar text,
  seo_description_en text,
  seo_description_ar text,
  seo_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  species_group text,
  accessory_group text,
  specs_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  badges_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  rating numeric NOT NULL DEFAULT 0,
  review_count integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid,
  updated_by uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.products ADD CONSTRAINT products_accessory_group_check CHECK (((accessory_group IS NULL) OR (char_length(accessory_group) <= 40)));
ALTER TABLE public.products ADD CONSTRAINT products_badges_json_check CHECK ((jsonb_typeof(badges_json) = 'array'::text));
ALTER TABLE public.products ADD CONSTRAINT products_brand_check CHECK (((brand IS NULL) OR (char_length(brand) <= 120)));
ALTER TABLE public.products ADD CONSTRAINT products_check CHECK (((compare_at_price IS NULL) OR ((compare_at_price >= (0)::numeric) AND (compare_at_price >= regular_price))));
ALTER TABLE public.products ADD CONSTRAINT products_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.products ADD CONSTRAINT products_description_ar_check CHECK (((description_ar IS NULL) OR (char_length(description_ar) <= 8000)));
ALTER TABLE public.products ADD CONSTRAINT products_description_en_check CHECK (((description_en IS NULL) OR (char_length(description_en) <= 8000)));
ALTER TABLE public.products ADD CONSTRAINT products_id_check CHECK (((id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'::text) AND ((char_length(id) >= 2) AND (char_length(id) <= 100))));
ALTER TABLE public.products ADD CONSTRAINT products_inventory_tracking_mode_check CHECK ((inventory_tracking_mode = ANY (ARRAY['product'::text, 'variant'::text])));
ALTER TABLE public.products ADD CONSTRAINT products_metadata_check CHECK ((jsonb_typeof(metadata) = 'object'::text));
ALTER TABLE public.products ADD CONSTRAINT products_name_ar_check CHECK (((name_ar IS NULL) OR (char_length(btrim(name_ar)) <= 200)));
ALTER TABLE public.products ADD CONSTRAINT products_name_en_check CHECK (((char_length(btrim(name_en)) >= 1) AND (char_length(btrim(name_en)) <= 200)));
ALTER TABLE public.products ADD CONSTRAINT products_pkey PRIMARY KEY (id);
ALTER TABLE public.products ADD CONSTRAINT products_product_type_check CHECK (((product_type IS NULL) OR (char_length(product_type) <= 80)));
ALTER TABLE public.products ADD CONSTRAINT products_rating_check CHECK (((rating >= (0)::numeric) AND (rating <= (5)::numeric)));
ALTER TABLE public.products ADD CONSTRAINT products_regular_price_check CHECK ((regular_price >= (0)::numeric));
ALTER TABLE public.products ADD CONSTRAINT products_review_count_check CHECK ((review_count >= 0));
ALTER TABLE public.products ADD CONSTRAINT products_seo_description_ar_check CHECK (((seo_description_ar IS NULL) OR (char_length(seo_description_ar) <= 500)));
ALTER TABLE public.products ADD CONSTRAINT products_seo_description_en_check CHECK (((seo_description_en IS NULL) OR (char_length(seo_description_en) <= 500)));
ALTER TABLE public.products ADD CONSTRAINT products_seo_metadata_check CHECK ((jsonb_typeof(seo_metadata) = 'object'::text));
ALTER TABLE public.products ADD CONSTRAINT products_seo_title_ar_check CHECK (((seo_title_ar IS NULL) OR (char_length(seo_title_ar) <= 200)));
ALTER TABLE public.products ADD CONSTRAINT products_seo_title_en_check CHECK (((seo_title_en IS NULL) OR (char_length(seo_title_en) <= 200)));
ALTER TABLE public.products ADD CONSTRAINT products_short_description_ar_check CHECK (((short_description_ar IS NULL) OR (char_length(short_description_ar) <= 500)));
ALTER TABLE public.products ADD CONSTRAINT products_short_description_en_check CHECK (((short_description_en IS NULL) OR (char_length(short_description_en) <= 500)));
ALTER TABLE public.products ADD CONSTRAINT products_sku_check CHECK ((sku ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$'::text));
ALTER TABLE public.products ADD CONSTRAINT products_slug_check CHECK (((slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'::text) AND ((char_length(slug) >= 2) AND (char_length(slug) <= 100))));
ALTER TABLE public.products ADD CONSTRAINT products_slug_key UNIQUE (slug);
ALTER TABLE public.products ADD CONSTRAINT products_species_group_check CHECK (((species_group IS NULL) OR (char_length(species_group) <= 40)));
ALTER TABLE public.products ADD CONSTRAINT products_specs_json_check CHECK ((jsonb_typeof(specs_json) = 'array'::text));
ALTER TABLE public.products ADD CONSTRAINT products_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'active'::text, 'archived'::text])));
ALTER TABLE public.products ADD CONSTRAINT products_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE INDEX products_brand_idx ON public.products USING btree (brand);
CREATE UNIQUE INDEX products_pkey ON public.products USING btree (id);
CREATE UNIQUE INDEX products_sku_ci_uidx ON public.products USING btree (upper(sku));
CREATE UNIQUE INDEX products_slug_key ON public.products USING btree (slug);
CREATE INDEX products_status_idx ON public.products USING btree (status, featured);

-- TABLE public.promo_codes (RLS=true)
CREATE TABLE public.promo_codes (
  id text NOT NULL,
  code text NOT NULL,
  label_en text,
  label_ar text,
  percent numeric NOT NULL,
  max_discount numeric NOT NULL DEFAULT 0,
  min_subtotal numeric NOT NULL DEFAULT 0,
  min_quantity integer NOT NULL DEFAULT 1,
  starts_at timestamp with time zone,
  ends_at timestamp with time zone,
  usage_limit integer NOT NULL DEFAULT 0,
  used_count integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  archived_at timestamp with time zone,
  notes text,
  include_all boolean NOT NULL DEFAULT false,
  allow_animals boolean NOT NULL DEFAULT false,
  allow_discounted boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_check CHECK (((starts_at IS NULL) OR (ends_at IS NULL) OR (ends_at > starts_at)));
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_code_check CHECK ((code ~ '^[A-Z0-9_-]{3,24}$'::text));
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_code_key UNIQUE (code);
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_max_discount_check CHECK ((max_discount >= (0)::numeric));
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_min_quantity_check CHECK ((min_quantity >= 1));
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_min_subtotal_check CHECK ((min_subtotal >= (0)::numeric));
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_percent_check CHECK (((percent > (0)::numeric) AND (percent <= (90)::numeric)));
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_pkey PRIMARY KEY (id);
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_usage_limit_check CHECK ((usage_limit >= 0));
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_used_count_check CHECK ((used_count >= 0));
CREATE UNIQUE INDEX promo_codes_code_key ON public.promo_codes USING btree (code);
CREATE UNIQUE INDEX promo_codes_pkey ON public.promo_codes USING btree (id);

-- TABLE public.promo_eligible_categories (RLS=true)
CREATE TABLE public.promo_eligible_categories (
  promo_id text NOT NULL,
  category_id text NOT NULL
);
ALTER TABLE public.promo_eligible_categories ADD CONSTRAINT promo_eligible_categories_category_fk FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE;
ALTER TABLE public.promo_eligible_categories ADD CONSTRAINT promo_eligible_categories_pkey PRIMARY KEY (promo_id, category_id);
ALTER TABLE public.promo_eligible_categories ADD CONSTRAINT promo_eligible_categories_promo_id_fkey FOREIGN KEY (promo_id) REFERENCES promo_codes(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX promo_eligible_categories_pkey ON public.promo_eligible_categories USING btree (promo_id, category_id);

-- TABLE public.promo_eligible_products (RLS=true)
CREATE TABLE public.promo_eligible_products (
  promo_id text NOT NULL,
  product_id text NOT NULL
);
ALTER TABLE public.promo_eligible_products ADD CONSTRAINT promo_eligible_products_pkey PRIMARY KEY (promo_id, product_id);
ALTER TABLE public.promo_eligible_products ADD CONSTRAINT promo_eligible_products_product_fk FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.promo_eligible_products ADD CONSTRAINT promo_eligible_products_promo_id_fkey FOREIGN KEY (promo_id) REFERENCES promo_codes(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX promo_eligible_products_pkey ON public.promo_eligible_products USING btree (promo_id, product_id);

-- TABLE public.promo_excluded_products (RLS=true)
CREATE TABLE public.promo_excluded_products (
  promo_id text NOT NULL,
  product_id text NOT NULL
);
ALTER TABLE public.promo_excluded_products ADD CONSTRAINT promo_excluded_products_pkey PRIMARY KEY (promo_id, product_id);
ALTER TABLE public.promo_excluded_products ADD CONSTRAINT promo_excluded_products_product_fk FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE public.promo_excluded_products ADD CONSTRAINT promo_excluded_products_promo_id_fkey FOREIGN KEY (promo_id) REFERENCES promo_codes(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX promo_excluded_products_pkey ON public.promo_excluded_products USING btree (promo_id, product_id);

-- TABLE public.promo_redemptions (RLS=true)
CREATE TABLE public.promo_redemptions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  promo_id text NOT NULL,
  promo_code text NOT NULL,
  order_reference text NOT NULL,
  customer_phone text,
  eligible_subtotal numeric NOT NULL DEFAULT 0,
  discount_amount numeric NOT NULL DEFAULT 0,
  discount_percent numeric NOT NULL DEFAULT 0,
  lines_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  release_token uuid NOT NULL DEFAULT gen_random_uuid(),
  released_at timestamp with time zone
);
ALTER TABLE public.promo_redemptions ADD CONSTRAINT promo_redemptions_discount_amount_check CHECK ((discount_amount >= (0)::numeric));
ALTER TABLE public.promo_redemptions ADD CONSTRAINT promo_redemptions_eligible_subtotal_check CHECK ((eligible_subtotal >= (0)::numeric));
ALTER TABLE public.promo_redemptions ADD CONSTRAINT promo_redemptions_order_reference_key UNIQUE (order_reference);
ALTER TABLE public.promo_redemptions ADD CONSTRAINT promo_redemptions_pkey PRIMARY KEY (id);
ALTER TABLE public.promo_redemptions ADD CONSTRAINT promo_redemptions_promo_id_fkey FOREIGN KEY (promo_id) REFERENCES promo_codes(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX promo_redemptions_order_reference_key ON public.promo_redemptions USING btree (order_reference);
CREATE UNIQUE INDEX promo_redemptions_pkey ON public.promo_redemptions USING btree (id);

-- TABLE public.site_content (RLS=true)
CREATE TABLE public.site_content (
  id text NOT NULL DEFAULT 'global'::text,
  content_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.site_content ADD CONSTRAINT site_content_pkey PRIMARY KEY (id);
ALTER TABLE public.site_content ADD CONSTRAINT site_content_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX site_content_pkey ON public.site_content USING btree (id);

-- TABLE public.stock_movements (RLS=true)
CREATE TABLE public.stock_movements (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  product_id text NOT NULL,
  variant_id uuid,
  previous_quantity integer NOT NULL,
  change_amount integer NOT NULL,
  new_quantity integer NOT NULL,
  reason text NOT NULL,
  movement_type text NOT NULL,
  order_id uuid,
  order_reference text,
  actor_id uuid,
  actor_label text NOT NULL DEFAULT ''::text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_actor_label_check CHECK ((char_length(actor_label) <= 200));
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_change_amount_check CHECK ((change_amount <> 0));
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_check CHECK ((new_quantity = (previous_quantity + change_amount)));
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_movement_type_check CHECK ((movement_type = ANY (ARRAY['opening'::text, 'adjustment'::text, 'increase'::text, 'decrease'::text, 'bulk_adjustment'::text, 'order_confirmed'::text, 'order_cancelled'::text, 'return_restock'::text])));
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_new_quantity_check CHECK ((new_quantity >= 0));
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_order_id_fkey FOREIGN KEY (order_id) REFERENCES order_drafts(id) ON DELETE RESTRICT;
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_order_reference_check CHECK (((order_reference IS NULL) OR (char_length(order_reference) <= 40)));
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_pkey PRIMARY KEY (id);
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_previous_quantity_check CHECK ((previous_quantity >= 0));
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT;
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_reason_check CHECK (((char_length(btrim(reason)) >= 2) AND (char_length(btrim(reason)) <= 500)));
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE RESTRICT;
CREATE INDEX stock_movements_created_idx ON public.stock_movements USING btree (created_at DESC);
CREATE INDEX stock_movements_order_idx ON public.stock_movements USING btree (order_id);
CREATE UNIQUE INDEX stock_movements_pkey ON public.stock_movements USING btree (id);
CREATE INDEX stock_movements_product_idx ON public.stock_movements USING btree (product_id, variant_id, created_at DESC);

-- TABLE public.store_settings (RLS=true)
CREATE TABLE public.store_settings (
  id text NOT NULL DEFAULT 'global'::text,
  settings_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.store_settings ADD CONSTRAINT store_settings_pkey PRIMARY KEY (id);
ALTER TABLE public.store_settings ADD CONSTRAINT store_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX store_settings_pkey ON public.store_settings USING btree (id);

-- TABLE public.storefront_config (RLS=true)
CREATE TABLE public.storefront_config (
  id text NOT NULL,
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.storefront_config ADD CONSTRAINT storefront_config_id_check CHECK ((id = 'global'::text));
ALTER TABLE public.storefront_config ADD CONSTRAINT storefront_config_pkey PRIMARY KEY (id);
ALTER TABLE public.storefront_config ADD CONSTRAINT storefront_config_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX storefront_config_pkey ON public.storefront_config USING btree (id);

-- TABLE public.vet_clinics (RLS=true)
CREATE TABLE public.vet_clinics (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  name text NOT NULL,
  city text NOT NULL,
  address text NOT NULL,
  phone text,
  maps_url text,
  opening_hours text,
  services_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  description text,
  verified boolean NOT NULL DEFAULT false,
  verified_at timestamp with time zone,
  verified_by uuid,
  active boolean NOT NULL DEFAULT true,
  area text,
  specialties_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  verification_status text NOT NULL DEFAULT 'pending'::text,
  identity_source text,
  address_source text,
  contact_source text,
  specialty_source text,
  evidence_reference text,
  verified_by_label text,
  review_due_at timestamp with time zone,
  status_reason text
);
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_address_check CHECK (((char_length(btrim(address)) >= 4) AND (char_length(btrim(address)) <= 400)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_address_source_check CHECK (((address_source IS NULL) OR (char_length(address_source) <= 300)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_area_check CHECK (((area IS NULL) OR (char_length(btrim(area)) <= 120)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_city_check CHECK (((char_length(btrim(city)) >= 2) AND (char_length(btrim(city)) <= 80)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_contact_source_check CHECK (((contact_source IS NULL) OR (char_length(contact_source) <= 300)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_description_check CHECK (((description IS NULL) OR (char_length(description) <= 1000)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_evidence_reference_check CHECK (((evidence_reference IS NULL) OR (char_length(evidence_reference) <= 500)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_identity_source_check CHECK (((identity_source IS NULL) OR (char_length(identity_source) <= 300)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_maps_url_check CHECK (((maps_url IS NULL) OR (maps_url ~* '^https?://'::text)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_name_check CHECK (((char_length(btrim(name)) >= 2) AND (char_length(btrim(name)) <= 160)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_opening_hours_check CHECK (((opening_hours IS NULL) OR (char_length(opening_hours) <= 240)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_phone_check CHECK (((phone IS NULL) OR (char_length(btrim(phone)) <= 40)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_pkey PRIMARY KEY (id);
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_specialties_json_check CHECK ((jsonb_typeof(specialties_json) = 'array'::text));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_specialty_source_check CHECK (((specialty_source IS NULL) OR (char_length(specialty_source) <= 300)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_status_reason_check CHECK (((status_reason IS NULL) OR (char_length(status_reason) <= 600)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_verification_status_check CHECK ((verification_status = ANY (ARRAY['pending'::text, 'under_review'::text, 'verified'::text, 'rejected'::text, 'expired'::text, 'suspended'::text])));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_verified_by_label_check CHECK (((verified_by_label IS NULL) OR (char_length(verified_by_label) <= 160)));
ALTER TABLE public.vet_clinics ADD CONSTRAINT vet_clinics_verified_state_check CHECK (((verified = (verification_status = 'verified'::text)) AND ((active = false) OR (verification_status = 'verified'::text))));
CREATE INDEX vet_clinics_active_verified_idx ON public.vet_clinics USING btree (active, verified DESC, city, name);
CREATE UNIQUE INDEX vet_clinics_pkey ON public.vet_clinics USING btree (id);
CREATE INDEX vet_clinics_public_directory_idx ON public.vet_clinics USING btree (active, verified, verification_status, city, area, name);

-- POLICY activity_log.activity_log_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY activity_log.activity_log_staff_insert (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_staff())
-- POLICY bot_conversations.bot_conversations_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY bot_conversations.bot_conversations_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY bot_conversations.bot_conversations_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY bot_conversations.bot_conversations_admin_write (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY bot_conversations.bot_conversations_public_insert (INSERT, permissive=PERMISSIVE, roles={anon,authenticated}, using=-, check=((char_length(session_key) >= 1) AND (char_length(session_key) <= 120)))
-- POLICY bot_messages.bot_messages_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY bot_messages.bot_messages_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY bot_messages.bot_messages_admin_write (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY bot_messages.bot_messages_public_insert (INSERT, permissive=PERMISSIVE, roles={anon,authenticated}, using=-, check=((sender = 'user'::text) AND ((char_length(btrim(text)) >= 1) AND (char_length(btrim(text)) <= 4000)) AND (EXISTS ( SELECT 1
   FROM bot_conversations c
  WHERE (c.id = bot_messages.conversation_id)))))
-- POLICY bot_misses.bot_misses_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY bot_misses.bot_misses_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY bot_misses.bot_misses_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY bot_misses.bot_misses_admin_write (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY bot_misses.bot_misses_public_insert (INSERT, permissive=PERMISSIVE, roles={anon,authenticated}, using=-, check=(resolved = false))
-- POLICY care_articles.care_articles_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY care_articles.care_articles_admin_insert (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY care_articles.care_articles_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY care_articles.care_articles_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=((status = 'published'::text) OR is_admin()), check=-)
-- POLICY categories.categories_admin_write (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY categories.categories_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=(((archived_at IS NULL) AND visible) OR is_staff()), check=-)
-- POLICY delivery_zones.delivery_zones_admin_write (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY delivery_zones.delivery_zones_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=true, check=-)
-- POLICY faq_entries.faq_entries_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY faq_entries.faq_entries_admin_insert (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY faq_entries.faq_entries_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY faq_entries.faq_entries_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=((status = 'published'::text) OR is_admin()), check=-)
-- POLICY follow_up_requests.follow_up_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY follow_up_requests.follow_up_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY follow_up_requests.follow_up_public_insert (INSERT, permissive=PERMISSIVE, roles={anon,authenticated}, using=-, check=((consent = true) AND (channel = ANY (ARRAY['whatsapp'::text, 'call'::text]))))
-- POLICY inquiries.inquiries_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY inquiries.inquiries_admin_insert (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY inquiries.inquiries_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY inquiries.inquiries_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY inquiries.inquiries_public_insert (INSERT, permissive=PERMISSIVE, roles={anon,authenticated}, using=-, check=((status = 'new'::text) AND (staff_notes IS NULL) AND ((char_length(btrim(name)) >= 2) AND (char_length(btrim(name)) <= 120)) AND (phone ~ '^\+?[0-9]{9,15}$'::text)))
-- POLICY inventory.inventory_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = inventory.product_id) AND (p.status = 'active'::text)))) OR is_staff()), check=-)
-- POLICY kb_entries.kb_entries_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY kb_entries.kb_entries_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY kb_entries.kb_entries_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY kb_entries.kb_entries_admin_write (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY kb_entries.kb_entries_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=(active OR is_admin()), check=-)
-- POLICY mascot_config.mascot_config_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY mascot_config.mascot_config_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY mascot_config.mascot_config_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY mascot_config.mascot_config_admin_write (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY mascot_config.mascot_config_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=true, check=-)
-- POLICY newsletter_campaigns.newsletter_campaigns_admin_all (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY newsletter_deliveries.newsletter_deliveries_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY newsletter_events.newsletter_events_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY newsletter_settings.newsletter_settings_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY newsletter_settings.newsletter_settings_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=true, check=-)
-- POLICY newsletter_signups.newsletter_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY newsletter_signups.newsletter_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY newsletter_signups.newsletter_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY order_draft_lines.order_draft_lines_staff_read (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_staff(), check=-)
-- POLICY order_drafts.order_drafts_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY order_drafts.order_drafts_public_insert (INSERT, permissive=PERMISSIVE, roles={anon,authenticated}, using=-, check=((status = ANY (ARRAY['draft'::text, 'sent_whatsapp'::text])) AND (reference_code ~ '^(PN|BL)-[0-9]{2}-[0-9]{4}$'::text) AND (subtotal >= (0)::numeric) AND (total >= (0)::numeric) AND (payment_status = 'unpaid'::text) AND (paid_at IS NULL) AND (paid_by IS NULL) AND (confirmed_at IS NULL) AND (confirmed_by IS NULL) AND (status_history = '[]'::jsonb)))
-- POLICY order_drafts.order_drafts_staff_insert (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_staff())
-- POLICY order_drafts.order_drafts_staff_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_staff(), check=-)
-- POLICY order_drafts.order_drafts_staff_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_staff(), check=is_staff())
-- POLICY order_stock_allocations.order_stock_allocations_staff_read (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_staff(), check=-)
-- POLICY product_categories.product_categories_admin_write (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY product_categories.product_categories_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=(((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_categories.product_id) AND (p.status = 'active'::text)))) AND (EXISTS ( SELECT 1
   FROM categories c
  WHERE ((c.id = product_categories.category_id) AND (c.archived_at IS NULL) AND c.visible)))) OR is_staff()), check=-)
-- POLICY product_images.product_images_admin_write (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY product_images.product_images_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_images.product_id) AND (p.status = 'active'::text)))) OR is_staff()), check=-)
-- POLICY product_option_values.product_option_values_admin_write (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY product_option_values.product_option_values_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=((active AND (EXISTS ( SELECT 1
   FROM (product_options po
     JOIN products p ON ((p.id = po.product_id)))
  WHERE ((po.id = product_option_values.option_id) AND po.active AND (p.status = 'active'::text))))) OR is_staff()), check=-)
-- POLICY product_options.product_options_admin_write (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY product_options.product_options_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=((active AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_options.product_id) AND (p.status = 'active'::text))))) OR is_staff()), check=-)
-- POLICY product_prices.product_prices_admin_write (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY product_prices.product_prices_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=true, check=-)
-- POLICY product_questions.product_questions_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY product_questions.product_questions_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY product_questions.product_questions_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY product_questions.product_questions_admin_write (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY product_questions.product_questions_public_insert (INSERT, permissive=PERMISSIVE, roles={anon,authenticated}, using=-, check=((status = 'pending'::text) AND (answer IS NULL) AND (answered_by IS NULL) AND (answered_at IS NULL) AND ((char_length(btrim(author_name)) >= 2) AND (char_length(btrim(author_name)) <= 80)) AND ((char_length(btrim(question)) >= 5) AND (char_length(btrim(question)) <= 600))))
-- POLICY product_questions.product_questions_public_select (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=((status = 'published'::text) OR is_admin()), check=-)
-- POLICY product_reviews.product_reviews_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY product_reviews.product_reviews_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY product_reviews.product_reviews_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY product_reviews.product_reviews_admin_write (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY product_reviews.product_reviews_public_insert (INSERT, permissive=PERMISSIVE, roles={anon,authenticated}, using=-, check=((status = 'pending'::text) AND (verified_purchase = false) AND ((char_length(btrim(author_name)) >= 2) AND (char_length(btrim(author_name)) <= 80)) AND ((char_length(btrim(body)) >= 10) AND (char_length(btrim(body)) <= 1000)) AND ((rating >= 1) AND (rating <= 5))))
-- POLICY product_reviews.product_reviews_public_select (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=((status = 'approved'::text) OR is_admin()), check=-)
-- POLICY product_variants.product_variants_admin_write (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY product_variants.product_variants_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=((active AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_variants.product_id) AND (p.status = 'active'::text))))) OR is_staff()), check=-)
-- POLICY products.products_admin_write (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY products.products_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=((status = 'active'::text) OR is_staff()), check=-)
-- POLICY promo_codes.promo_codes_admin (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY promo_eligible_categories.promo_eligible_categories_admin (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY promo_eligible_categories.promo_eligible_categories_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=true, check=-)
-- POLICY promo_eligible_products.promo_eligible_products_admin (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY promo_eligible_products.promo_eligible_products_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=true, check=-)
-- POLICY promo_excluded_products.promo_excluded_products_admin (ALL, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY promo_excluded_products.promo_excluded_products_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=true, check=-)
-- POLICY promo_redemptions.promo_redemptions_admin (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY site_content.site_content_admin_insert (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY site_content.site_content_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY site_content.site_content_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=true, check=-)
-- POLICY stock_movements.stock_movements_staff_read (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_staff(), check=-)
-- POLICY store_settings.store_settings_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY store_settings.store_settings_admin_write (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY store_settings.store_settings_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=true, check=-)
-- POLICY storefront_config.storefront_config_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY storefront_config.storefront_config_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY storefront_config.storefront_config_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY storefront_config.storefront_config_admin_write (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY storefront_config.storefront_config_public_read (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=true, check=-)
-- POLICY vet_clinics.vet_clinics_admin_delete (DELETE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY vet_clinics.vet_clinics_admin_select (SELECT, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=-)
-- POLICY vet_clinics.vet_clinics_admin_update (UPDATE, permissive=PERMISSIVE, roles={authenticated}, using=is_admin(), check=is_admin())
-- POLICY vet_clinics.vet_clinics_admin_write (INSERT, permissive=PERMISSIVE, roles={authenticated}, using=-, check=is_admin())
-- POLICY vet_clinics.vet_clinics_public_select (SELECT, permissive=PERMISSIVE, roles={anon,authenticated}, using=(((active = true) AND (verified = true) AND (verification_status = 'verified'::text) AND ((review_due_at IS NULL) OR (review_due_at > now()))) OR is_admin()), check=-)
CREATE TRIGGER bot_conversations_touch BEFORE UPDATE ON public.bot_conversations FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER categories_guard_parent_cycle BEFORE INSERT OR UPDATE OF parent_id, id ON public.categories FOR EACH ROW EXECUTE FUNCTION guard_category_parent_cycle();
CREATE TRIGGER categories_touch BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER delivery_zones_touch BEFORE UPDATE ON public.delivery_zones FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER inventory_guard_target BEFORE INSERT OR DELETE OR UPDATE ON public.inventory FOR EACH ROW EXECUTE FUNCTION guard_inventory_target();
CREATE TRIGGER inventory_touch BEFORE UPDATE ON public.inventory FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER kb_entries_touch BEFORE UPDATE ON public.kb_entries FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER mascot_config_touch BEFORE UPDATE ON public.mascot_config FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER newsletter_signups_normalize BEFORE INSERT OR UPDATE OF email ON public.newsletter_signups FOR EACH ROW EXECUTE FUNCTION newsletter_normalize_email();
CREATE TRIGGER newsletter_signups_touch BEFORE UPDATE ON public.newsletter_signups FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER order_draft_lines_immutable BEFORE UPDATE ON public.order_draft_lines FOR EACH ROW EXECUTE FUNCTION prevent_order_line_mutation();
CREATE TRIGGER order_drafts_capture_lines AFTER INSERT ON public.order_drafts FOR EACH ROW EXECUTE FUNCTION capture_order_lines();
CREATE TRIGGER order_drafts_guard_payment BEFORE INSERT OR UPDATE ON public.order_drafts FOR EACH ROW EXECUTE FUNCTION guard_order_payment();
CREATE TRIGGER order_drafts_guard_promo BEFORE INSERT ON public.order_drafts FOR EACH ROW EXECUTE FUNCTION guard_order_promo();
CREATE TRIGGER order_drafts_guard_status BEFORE UPDATE OF status ON public.order_drafts FOR EACH ROW EXECUTE FUNCTION guard_order_status_transition();
CREATE TRIGGER order_drafts_protect_snapshot BEFORE UPDATE ON public.order_drafts FOR EACH ROW EXECUTE FUNCTION protect_order_snapshot();
CREATE TRIGGER order_drafts_stock_lifecycle AFTER INSERT OR UPDATE OF status ON public.order_drafts FOR EACH ROW EXECUTE FUNCTION handle_order_stock_lifecycle();
CREATE TRIGGER order_drafts_touch BEFORE UPDATE ON public.order_drafts FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER product_option_values_guard_deactivation BEFORE UPDATE OF active ON public.product_option_values FOR EACH ROW EXECUTE FUNCTION guard_option_value_deactivation();
CREATE TRIGGER product_option_values_touch BEFORE UPDATE ON public.product_option_values FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER product_options_guard_deactivation BEFORE UPDATE OF active ON public.product_options FOR EACH ROW EXECUTE FUNCTION guard_option_deactivation();
CREATE TRIGGER product_options_touch BEFORE UPDATE ON public.product_options FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER product_prices_touch BEFORE UPDATE ON public.product_prices FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER product_questions_touch BEFORE UPDATE ON public.product_questions FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER product_reviews_touch BEFORE UPDATE ON public.product_reviews FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER product_variants_guard_combination BEFORE INSERT OR UPDATE OF product_id, option_values, active ON public.product_variants FOR EACH ROW EXECUTE FUNCTION guard_variant_combination();
CREATE TRIGGER product_variants_guard_sku_unique BEFORE INSERT OR UPDATE OF sku ON public.product_variants FOR EACH ROW EXECUTE FUNCTION guard_catalog_sku_unique();
CREATE TRIGGER product_variants_touch BEFORE UPDATE ON public.product_variants FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER products_archive_timestamp BEFORE INSERT OR UPDATE OF status, archived_at ON public.products FOR EACH ROW EXECUTE FUNCTION set_product_archive_timestamp();
CREATE TRIGGER products_guard_inventory_mode BEFORE UPDATE OF inventory_tracking_mode ON public.products FOR EACH ROW EXECUTE FUNCTION guard_product_inventory_mode();
CREATE TRIGGER products_guard_sku_unique BEFORE INSERT OR UPDATE OF sku ON public.products FOR EACH ROW EXECUTE FUNCTION guard_catalog_sku_unique();
CREATE TRIGGER products_touch BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER promo_codes_touch BEFORE UPDATE ON public.promo_codes FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER stock_movements_immutable BEFORE DELETE OR UPDATE ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION prevent_stock_movement_mutation();
CREATE TRIGGER storefront_config_touch BEFORE UPDATE ON public.storefront_config FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER vet_clinics_enforce_verification BEFORE INSERT OR UPDATE ON public.vet_clinics FOR EACH ROW EXECUTE FUNCTION enforce_vet_clinic_verification();
CREATE TRIGGER vet_clinics_touch BEFORE UPDATE ON public.vet_clinics FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- Function inventory (SHA-256 of pg_get_functiondef)
-- FUNCTION append_bot_message(uuid,text,text,jsonb) security_definer=true config=["search_path=public"] md5=8381df7945d551cc981b7f9bb3037a04
-- FUNCTION armor(bytea) security_definer=false config=null md5=f6d2959639d44048e31b0b9a869efa66
-- FUNCTION armor(bytea,text[],text[]) security_definer=false config=null md5=1bce182b530c0933287cdf307667e70f
-- FUNCTION capture_order_lines() security_definer=true config=["search_path=public"] md5=cf9738a41a2ad33347d6798d4d5920d7
-- FUNCTION catalog_resolve_line(text,uuid,jsonb) security_definer=true config=["search_path=public"] md5=7af63dc54288a4d6ef4e3b61c644e328
-- FUNCTION crypt(text,text) security_definer=false config=null md5=0939715a0bd721d85d420be1aee841c7
-- FUNCTION dearmor(text) security_definer=false config=null md5=d7729372e3d9336abc8d7741203a42e4
-- FUNCTION decrypt(bytea,bytea,text) security_definer=false config=null md5=d7d544993f5eb2f2442a40bc9649abdf
-- FUNCTION decrypt_iv(bytea,bytea,bytea,text) security_definer=false config=null md5=e16d9883f8115f21498926b02d6d68f2
-- FUNCTION digest(bytea,text) security_definer=false config=null md5=f95b6d7c3e7b772aaa79cd847eca825b
-- FUNCTION digest(text,text) security_definer=false config=null md5=6b75958a35b3317d784bfa9f6b4f44b5
-- FUNCTION encrypt(bytea,bytea,text) security_definer=false config=null md5=2db5595d113688d14c7a081025de55ee
-- FUNCTION encrypt_iv(bytea,bytea,bytea,text) security_definer=false config=null md5=607102fa4c3c8e98c9a2eea7bc631546
-- FUNCTION enforce_vet_clinic_verification() security_definer=true config=["search_path=public"] md5=9edaf4cc04cc3664e55f7d39b98129b7
-- FUNCTION flag_bot_handoff(uuid,text,text) security_definer=true config=["search_path=public"] md5=94a0ccae2f43ef42c6b9c65cb37f9b7f
-- FUNCTION fulfill_order_stock(uuid) security_definer=true config=["search_path=public"] md5=01b6bd0237a1dff74d2bd4e685c1a472
-- FUNCTION gen_random_bytes(integer) security_definer=false config=null md5=767c42f6188fd5c462c3e27384858565
-- FUNCTION public.gen_random_uuid() security_definer=false config=null md5=ff30e0a6015ca70d7bb1a880f09a11bf
-- FUNCTION gen_salt(text) security_definer=false config=null md5=75059627384e3cc1164aa5bfeeb91fce
-- FUNCTION gen_salt(text,integer) security_definer=false config=null md5=33498c853264afae81c9eef1e42637dd
-- FUNCTION guard_catalog_sku_unique() security_definer=true config=["search_path=public"] md5=25f3340c258b0ec9787cd895520118e2
-- FUNCTION guard_category_parent_cycle() security_definer=true config=["search_path=public"] md5=2b259d1824aec246748273a84819c69c
-- FUNCTION guard_inventory_target() security_definer=true config=["search_path=public"] md5=33af89d09897ddc094b35012cef1a173
-- FUNCTION guard_option_deactivation() security_definer=true config=["search_path=public"] md5=9e5e90257c3c9cb7301baa19db8d87dc
-- FUNCTION guard_option_value_deactivation() security_definer=true config=["search_path=public"] md5=31795ca7f43d1d260c547ac4d7ad1870
-- FUNCTION guard_order_payment() security_definer=true config=["search_path=public"] md5=33db0e88c049239197662d206f09b73b
-- FUNCTION guard_order_promo() security_definer=true config=["search_path=public"] md5=b12175c00d3d58660ee687bf977a74f6
-- FUNCTION guard_order_status_transition() security_definer=true config=["search_path=public"] md5=336b80fd44e2258df33dd35598504286
-- FUNCTION guard_product_inventory_mode() security_definer=true config=["search_path=public"] md5=58bdfe053840f836c8d2656525511404
-- FUNCTION guard_variant_combination() security_definer=true config=["search_path=public"] md5=12cd53bf14cc014b1011ade498520fb9
-- FUNCTION handle_order_stock_lifecycle() security_definer=true config=["search_path=public"] md5=52c6f5c5c7dbe77e6db446b7e79ee8a6
-- FUNCTION hmac(bytea,bytea,text) security_definer=false config=null md5=255f76d34f69f526e821c43c1924e758
-- FUNCTION hmac(text,text,text) security_definer=false config=null md5=1fa6ecfa0fbb980310ed74909d1315cd
-- FUNCTION inventory_adjust_stock(text,uuid,integer,text) security_definer=true config=["search_path=public"] md5=e2bf0de599e1bf29fdbe498315afd845
-- FUNCTION inventory_apply_change(text,uuid,integer,text,text,uuid,text,uuid,text) security_definer=true config=["search_path=public"] md5=f4e382bb7ce7a00e764fc901e862ece7
-- FUNCTION inventory_bulk_adjust(jsonb,text) security_definer=true config=["search_path=public"] md5=550dd5f3cfa9c350b54069bbf81b5d11
-- FUNCTION inventory_set_low_stock_threshold(text,uuid,integer) security_definer=true config=["search_path=public"] md5=52d46683e04a9591e601aec1f14a7277
-- FUNCTION inventory_set_stock(text,uuid,integer,text,text) security_definer=true config=["search_path=public"] md5=282077c85beb666e42079935e6a51ba1
-- FUNCTION is_admin() security_definer=true config=["search_path=public"] md5=b49e706933c0404395ff18f49b56eba0
-- FUNCTION is_staff() security_definer=true config=["search_path=public"] md5=09ee462c437ed5b4595c904a49cd0c11
-- FUNCTION newsletter_normalize_email() security_definer=false config=null md5=bcd9b6bcf243a166fbfb8ea9afb8b8b1
-- FUNCTION newsletter_subscribe(text,text,text) security_definer=true config=["search_path=public"] md5=17565400227018fa0600abfac343f02d
-- FUNCTION newsletter_unsubscribe(uuid) security_definer=true config=["search_path=public"] md5=78b27f6ce45cbaa88afcdbf9d549e6e8
-- FUNCTION order_quote(jsonb,text,text,text) security_definer=true config=["search_path=public"] md5=978747109246eeb0f2a0cec8955e721f
-- FUNCTION pgp_armor_headers(text) security_definer=false config=null md5=e8e0141fd364a9f4f2bb77cddefc1375
-- FUNCTION pgp_key_id(bytea) security_definer=false config=null md5=65a7e7e64c0e9357f3d9ef90684fc901
-- FUNCTION pgp_pub_decrypt(bytea,bytea) security_definer=false config=null md5=8405a5854d6a196497505558a08836d6
-- FUNCTION pgp_pub_decrypt(bytea,bytea,text) security_definer=false config=null md5=f75b5fe07aa0b9878dd0c4b740b4b7c0
-- FUNCTION pgp_pub_decrypt(bytea,bytea,text,text) security_definer=false config=null md5=19e39f76f9c02c23f186c03708a697b6
-- FUNCTION pgp_pub_decrypt_bytea(bytea,bytea) security_definer=false config=null md5=67dc9e8d117eaceb2ecb2b9ecd4a84bd
-- FUNCTION pgp_pub_decrypt_bytea(bytea,bytea,text) security_definer=false config=null md5=b454111dbd336c971f5f943d034522ee
-- FUNCTION pgp_pub_decrypt_bytea(bytea,bytea,text,text) security_definer=false config=null md5=6bfe210845fb03480bd1c6ba0a23c8ab
-- FUNCTION pgp_pub_encrypt(text,bytea) security_definer=false config=null md5=35b1cfe47cb1c41981ca0cc47d180ff1
-- FUNCTION pgp_pub_encrypt(text,bytea,text) security_definer=false config=null md5=69c8935398e493c55f1a4416f5e19634
-- FUNCTION pgp_pub_encrypt_bytea(bytea,bytea) security_definer=false config=null md5=4652e16255901f99b425e1591ac4067b
-- FUNCTION pgp_pub_encrypt_bytea(bytea,bytea,text) security_definer=false config=null md5=a9e9a634c9e5b0043e6545b31bc61abc
-- FUNCTION pgp_sym_decrypt(bytea,text) security_definer=false config=null md5=964df44396e5184c4edd079067e0b616
-- FUNCTION pgp_sym_decrypt(bytea,text,text) security_definer=false config=null md5=03a9646c8b0a1df4e03651a942f28462
-- FUNCTION pgp_sym_decrypt_bytea(bytea,text) security_definer=false config=null md5=85bf7797885fc606a004da1491be44d4
-- FUNCTION pgp_sym_decrypt_bytea(bytea,text,text) security_definer=false config=null md5=7efaa9f9cd67e698d2c1746a6b1869da
-- FUNCTION pgp_sym_encrypt(text,text) security_definer=false config=null md5=9de92e2e6e5911ada3edb52d67cce15a
-- FUNCTION pgp_sym_encrypt(text,text,text) security_definer=false config=null md5=780e212e582eccd1b836f953192aad99
-- FUNCTION pgp_sym_encrypt_bytea(bytea,text) security_definer=false config=null md5=4e6c92a8b7d749d0848233de20e747d9
-- FUNCTION pgp_sym_encrypt_bytea(bytea,text,text) security_definer=false config=null md5=6ebf4ffeeb75d708ea16cd9cc2628cca
-- FUNCTION prevent_order_line_mutation() security_definer=true config=["search_path=public"] md5=08ceeba6067b59ac820d1f8f07e18b98
-- FUNCTION prevent_stock_movement_mutation() security_definer=true config=["search_path=public"] md5=535e5c720a7ca4d472643ba74f157c2c
-- FUNCTION product_unit_price(text) security_definer=true config=["search_path=public"] md5=a898d4b09a32fcd9aaf880a24f6eee90
-- FUNCTION promo_preview(text,jsonb) security_definer=true config=["search_path=public"] md5=fb6a1aa5dc9227da188f1cd3b95faf3b
-- FUNCTION promo_preview_core(text,jsonb,boolean) security_definer=true config=["search_path=public"] md5=d9d7af7f81abf6ab43eda7ad40fe5f24
-- FUNCTION promo_release(text,uuid) security_definer=true config=["search_path=public"] md5=1e183ce0ec1affecc98a9bfe99d87839
-- FUNCTION promo_repoint(text,text,uuid) security_definer=true config=["search_path=public"] md5=d410ac5855984b6e43795e8f0ed0fa17
-- FUNCTION promo_reserve(text,text,jsonb,text) security_definer=true config=["search_path=public"] md5=a2e9901b3d23d8e88e31f0521f1e8c1e
-- FUNCTION protect_order_snapshot() security_definer=true config=["search_path=public"] md5=bf33f45256daa32138d53cf08103245a
-- FUNCTION record_bot_miss(text,text,text) security_definer=true config=["search_path=public"] md5=24a14f321dd0b84393309bebde0dbe04
-- FUNCTION release_order_stock(uuid) security_definer=true config=["search_path=public"] md5=7b110fb52a07b2ebe4b4b35af0eaf889
-- FUNCTION restock_returned_item(uuid,text,integer,text) security_definer=true config=["search_path=public"] md5=1327387f606741ad0474be07ad9b99f4
-- FUNCTION set_product_archive_timestamp() security_definer=false config=["search_path=public"] md5=89484b0cacf1753790896156d59d9d2a
-- FUNCTION set_product_inventory_mode(text,text) security_definer=true config=["search_path=public"] md5=c0467e7a75c6e86da98586371f3ebbf6
-- FUNCTION submit_product_review(text,text,text,text,smallint,text,text,text) security_definer=true config=["search_path=public"] md5=b053241a3a54f7f6e8dd7253d804762e
-- FUNCTION touch_updated_at() security_definer=false config=null md5=36b361748baaa4dabcaebd894ad4e734
-- FUNCTION update_order_details(text,text,jsonb) security_definer=true config=["search_path=public"] md5=d99f556be2a596c3fa237078e31e8505
