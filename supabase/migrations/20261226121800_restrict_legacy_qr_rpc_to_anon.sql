REVOKE EXECUTE ON FUNCTION public.get_qr_menu(uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.place_qr_order(uuid,text,text,jsonb) FROM authenticated;
