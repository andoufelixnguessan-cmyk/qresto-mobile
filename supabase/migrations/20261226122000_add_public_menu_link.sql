CREATE OR REPLACE FUNCTION public.get_public_menu(p_slug text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
SELECT jsonb_build_object(
  'restaurant', jsonb_build_object(
    'id', r.id,
    'name', r.name,
    'slug', r.slug,
    'logo_url', r.logo_url,
    'description', r.description,
    'address', r.address,
    'phone', r.phone,
    'currency', r.currency
  ),
  'table', NULL,
  'categories', COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'description', c.description,
        'sort_order', c.sort_order,
        'products', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', p.id,
              'name', p.name,
              'description', p.description,
              'image_url', p.image_url,
              'price_xof', p.price_xof,
              'sort_order', p.sort_order
            ) ORDER BY p.sort_order, p.name
          )
          FROM public.products p
          WHERE p.restaurant_id = r.id
            AND p.category_id = c.id
            AND p.is_available
        ), '[]'::jsonb)
      ) ORDER BY c.sort_order, c.name
    )
    FROM public.categories c
    WHERE c.restaurant_id = r.id AND c.is_active
  ), '[]'::jsonb)
)
FROM public.restaurants r
WHERE r.slug = lower(trim(coalesce(p_slug,'')))
  AND r.is_active
LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.place_public_order_v2(
  p_slug text,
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
  v_order_id uuid;
  v_total bigint := 0;
  v_item jsonb;
  v_product record;
  v_qty integer;
BEGIN
  IF p_service_type IS NULL OR p_service_type NOT IN ('takeaway','delivery') THEN
    RAISE EXCEPTION 'Choisissez à emporter ou livraison pour une commande depuis le menu public';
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

  SELECT r.id INTO v_restaurant_id
  FROM public.restaurants r
  WHERE r.slug = lower(trim(coalesce(p_slug,'')))
    AND r.is_active
  LIMIT 1;

  IF v_restaurant_id IS NULL THEN
    RAISE EXCEPTION 'Restaurant introuvable ou indisponible';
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
    v_restaurant_id, NULL,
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

REVOKE ALL ON FUNCTION public.get_public_menu(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_menu(text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_menu(text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.place_public_order_v2(text,text,text,jsonb,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.place_public_order_v2(text,text,text,jsonb,text,text,text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_public_order_v2(text,text,text,jsonb,text,text,text) TO anon, authenticated;
