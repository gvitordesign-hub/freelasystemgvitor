-- Comprovantes e notas fiscais: depósito privado, uma pasta por conta
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('comprovantes', 'comprovantes', false, 10485760,
   '{application/pdf,application/xml,text/xml,image/jpeg,image/png,image/webp}');

CREATE POLICY comprovantes_ler ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'comprovantes' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
CREATE POLICY comprovantes_enviar ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'comprovantes' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
CREATE POLICY comprovantes_apagar ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'comprovantes' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
