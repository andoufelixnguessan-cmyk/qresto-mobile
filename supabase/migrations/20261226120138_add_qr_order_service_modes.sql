ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS service_type text NOT NULL DEFAULT 'dine_in',
  ADD COLUMN IF NOT EXISTS customer_phone text,
  ADD COLUMN IF NOT EXISTS delivery_address text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_service_type_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_service_type_check
      CHECK (service_type = ANY (ARRAY['dine_in','takeaway','delivery']));
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.place_qr_order_v2(
  p_token uuid,
  p_customer_name text,
  p_customer_note text,
  p_items jsonb,
  p_service_type text,
  p_customer_phone text DEFAULT NULL,
  p_delivery_address text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_restaurant_id uuid;
  v_table_id uuid;
  v_order_id uuid;
  v_total bigint := 0;
  v_item jsonb;
  v_product record;
  v_qty integer;
BEGIN
  IF p_service_type IS NULL OR p_service_type NOT IN ('dine_in','takeaway','delivery') THEN
    RAISE EXCEPTION 'Mode de commande invalide';
  END IF;

  IF p_service_type = 'delivery'
     AND (nullif(trim(coalesce(p_customer_phone,'')), '') IS NULL
       OR nullif(trim(coalesce(p_delivery_address,'')), '') IS NULL) THEN
    RAISE EXCEPTION 'Le téléphone et l’adresse sont obligatoires pour une livraison';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 30 THEN
    RAISE EXCEPTION 'Panier invalide';
  END IF;

  SELECT r.id, t.id
    INTO v_restaurant_id, v_table_id
  FROM public.restaurant_tables t
  JOIN public.restaurants r ON r.id = t.restaurant_id
  WHERE t.qr_token = p_token AND t.is_active AND r.is_active
  LIMIT 1;

  IF v_restaurant_id IS NULL THEN
    RAISE EXCEPTION 'QR code invalide ou désactivé';
  END IF;

  IF p_service_type <> 'dine_in' THEN
    v_table_id := NULL;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF coalesce(v_item->>'quantity','') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'Quantité invalide';
    END IF;
    v_qty := (v_item->>'quantity')::integer;
    IF v_qty < 1 OR v_qty > 100 THEN
      RAISE EXCEPTION 'Quantité invalide';
    END IF;

    SELECT p.id, p.name, p.price_xof
      INTO v_product
    FROM public.products p
    WHERE p.id = (v_item->>'product_id')::uuid
      AND p.restaurant_id = v_restaurant_id
      AND p.is_available;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Un produit n’est plus disponible';
    END IF;

    v_total := v_total + (v_product.price_xof * v_qty);
  END LOOP;

  INSERT INTO public.orders(
    restaurant_id, table_id, customer_name, customer_note,
    status, payment_status, total_xof, service_type,
    customer_phone, delivery_address
  )
  VALUES (
    v_restaurant_id, v_table_id,
    nullif(trim(coalesce(p_customer_name,'')), ''),
    nullif(trim(coalesce(p_customer_note,'')), ''),
    'awaiting_payment', 'unpaid', v_total, p_service_type,
    nullif(trim(coalesce(p_customer_phone,'')), ''),
    CASE WHEN p_service_type = 'delivery'
      THEN nullif(trim(coalesce(p_delivery_address,'')), '')
      ELSE NULL
    END
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::integer;
    SELECT p.id, p.name, p.price_xof
      INTO v_product
    FROM public.products p
    WHERE p.id = (v_item->>'product_id')::uuid
      AND p.restaurant_id = v_restaurant_id
      AND p.is_available;

    INSERT INTO public.order_items(
      restaurant_id, order_id, product_id, product_name,
      unit_price_xof, quantity, note
    )
    VALUES (
      v_restaurant_id, v_order_id, v_product.id, v_product.name,
      v_product.price_xof, v_qty,
      nullif(trim(coalesce(v_item->>'note','')), '')
    );
  END LOOP;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', (SELECT o.order_number FROM public.orders o WHERE o.id = v_order_id),
    'total_xof', v_total,
    'service_type', p_service_type
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.place_qr_order_v2(uuid,text,text,jsonb,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.place_qr_order_v2(uuid,text,text,jsonb,text,text,text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_qr_order_v2(uuid,text,text,jsonb,text,text,text) TO anon, authenticated;
