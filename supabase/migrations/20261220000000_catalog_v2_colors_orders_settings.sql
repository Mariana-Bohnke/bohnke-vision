-- ============================================================================
-- Böhnke Vision — Catalog V2 Migration
-- Adds color variants, frame metadata, store settings (WhatsApp + Cloudinary),
-- order history (without prices), and secure RLS policies.
-- Safe to run multiple times (idempotent).
-- ============================================================================

-- 1. Extend frames table with color variants & optional fields
ALTER TABLE public.frames
  ADD COLUMN IF NOT EXISTS subcategory text,
  ADD COLUMN IF NOT EXISTS quantity integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS gender text DEFAULT 'Unissex',
  ADD COLUMN IF NOT EXISTS colors jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS is_featured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Relax category CHECK constraint if needed so future collections can be added flexibly
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'frames_category_check'
      AND conrelid = 'public.frames'::regclass
  ) THEN
    ALTER TABLE public.frames DROP CONSTRAINT frames_category_check;
  END IF;
END $$;

-- Ensure indexes for fast catalog filtering
CREATE INDEX IF NOT EXISTS idx_frames_category ON public.frames (category);
CREATE INDEX IF NOT EXISTS idx_frames_subcategory ON public.frames (subcategory);
CREATE INDEX IF NOT EXISTS idx_frames_created_at ON public.frames (created_at DESC);

-- Ensure authenticated admins can update and delete frames
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'frames' AND policyname = 'Authenticated users can update frames'
  ) THEN
    CREATE POLICY "Authenticated users can update frames"
      ON public.frames
      FOR UPDATE
      TO authenticated
      USING (true)
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'frames' AND policyname = 'Authenticated users can delete frames'
  ) THEN
    CREATE POLICY "Authenticated users can delete frames"
      ON public.frames
      FOR DELETE
      TO authenticated
      USING (true);
  END IF;
END $$;

-- 2. Store settings table (singleton row id = 'default')
CREATE TABLE IF NOT EXISTS public.store_settings (
  id text PRIMARY KEY DEFAULT 'default',
  store_name text NOT NULL DEFAULT 'Böhnke',
  whatsapp_number text NOT NULL DEFAULT '5584996386557',
  hero_title text NOT NULL DEFAULT 'Revele o seu brilho',
  hero_subtitle text NOT NULL DEFAULT 'Design atemporal, leveza e precisão óptica em cada detalhe.',
  cloudinary_cloud_name text DEFAULT '',
  cloudinary_upload_preset text DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.store_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'store_settings' AND policyname = 'Anyone can view store settings'
  ) THEN
    CREATE POLICY "Anyone can view store settings"
      ON public.store_settings
      FOR SELECT
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'store_settings' AND policyname = 'Authenticated users can manage store settings'
  ) THEN
    CREATE POLICY "Authenticated users can manage store settings"
      ON public.store_settings
      FOR ALL
      TO authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- 3. Orders table (stores WhatsApp order reports — quantities & colors, NO prices)
CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  order_code text NOT NULL,
  customer_name text NOT NULL,
  store_name text,
  customer_phone text,
  notes text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_models integer NOT NULL DEFAULT 0,
  total_pieces integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'novo'
);

CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'orders' AND policyname = 'Anyone can create orders'
  ) THEN
    CREATE POLICY "Anyone can create orders"
      ON public.orders
      FOR INSERT
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'orders' AND policyname = 'Authenticated users can manage orders'
  ) THEN
    CREATE POLICY "Authenticated users can manage orders"
      ON public.orders
      FOR ALL
      TO authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;
