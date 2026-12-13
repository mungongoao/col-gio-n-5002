-- Corrige telefones angolanos antigos guardados sem o indicativo +244.
-- A normalização ocorre durante a validação pelo ADM, preservando o número
-- original equivalente e sincronizando profiles com auth.users.

CREATE OR REPLACE FUNCTION public.validar_telefone_utilizador(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_telefone text;
  v_digitos text;
  v_status text;
  v_auth_user_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sessão não autenticada.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Apenas o ADM pode validar telefones.';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'O ADM não pode validar o próprio telefone.';
  END IF;

  SELECT telefone, telefone_status
    INTO v_telefone, v_status
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil não encontrado.';
  END IF;

  IF v_telefone IS NULL OR btrim(v_telefone) = '' THEN
    RAISE EXCEPTION 'Este utilizador ainda não registou um telefone.';
  END IF;

  -- Aceita números locais angolanos com 9 dígitos e números já
  -- internacionais, removendo espaços, parênteses e hífenes.
  v_digitos := regexp_replace(v_telefone, '\D', '', 'g');

  IF length(v_digitos) = 9 AND v_digitos LIKE '9%' THEN
    v_telefone := '+244' || v_digitos;
  ELSIF length(v_digitos) = 12 AND v_digitos LIKE '2449%' THEN
    v_telefone := '+' || v_digitos;
  ELSIF length(v_digitos) = 11 AND v_digitos LIKE '02449%' THEN
    v_telefone := '+' || substring(v_digitos FROM 2);
  ELSE
    RAISE EXCEPTION 'Introduza um número angolano válido. Exemplo: +244930913274.';
  END IF;

  IF v_telefone !~ '^\+2449[0-9]{8}$' THEN
    RAISE EXCEPTION 'Introduza um número angolano válido. Exemplo: +244930913274.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM auth.users
    WHERE phone = v_telefone AND id <> p_user_id
  ) THEN
    RAISE EXCEPTION 'Este telefone já está associado a outra conta de autenticação.';
  END IF;

  -- Actualiza o perfil para E.164. O trigger de segurança coloca a validação
  -- novamente como pendente; a função conclui a validação logo abaixo.
  IF v_telefone IS DISTINCT FROM (SELECT telefone FROM public.profiles WHERE id = p_user_id) THEN
    UPDATE public.profiles
    SET telefone = v_telefone
    WHERE id = p_user_id;
  END IF;

  IF v_status = 'VALIDADO'
     AND EXISTS (
       SELECT 1 FROM auth.users
       WHERE id = p_user_id AND phone = v_telefone AND phone_confirmed_at IS NOT NULL
     ) THEN
    RETURN true;
  END IF;

  IF v_status IS DISTINCT FROM 'PENDENTE' AND v_status IS DISTINCT FROM 'VALIDADO' THEN
    RAISE EXCEPTION 'Estado de validação não reconhecido.';
  END IF;

  UPDATE auth.users
  SET phone = v_telefone,
      phone_confirmed_at = now(),
      updated_at = now()
  WHERE id = p_user_id
  RETURNING id INTO v_auth_user_id;

  IF v_auth_user_id IS NULL THEN
    RAISE EXCEPTION 'Conta de autenticação não encontrada. Contacte o suporte antes de validar.';
  END IF;

  UPDATE public.profiles
  SET telefone = v_telefone,
      telefone_status = 'VALIDADO',
      telefone_validado_em = now(),
      telefone_validado_por = auth.uid()
  WHERE id = p_user_id;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.validar_telefone_utilizador(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validar_telefone_utilizador(uuid) TO authenticated;
