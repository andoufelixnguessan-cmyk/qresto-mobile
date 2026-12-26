REVOKE EXECUTE ON FUNCTION public.get_public_menu(text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.place_public_order_v2(text,text,text,jsonb,text,text,text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.place_qr_order_v2(uuid,text,text,jsonb,text,text,text) FROM authenticated;
