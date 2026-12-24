import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { guardarDadosOffline, lerDadosOffline } from "./offline-notas";
import type { Nota } from "./avaliacao";

export type Papel = "admin" | "pedagogico" | "coordenador" | "professor" | "encarregado";

export const NOMES_PAPEL: Record<Papel, string> = {
  admin: "Administrador (ADM)",
  pedagogico: "Pedagógico",
  coordenador: "Coordenador",
  professor: "Professor",
  encarregado: "Encarregado de Educação",
};

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user?.id;
      if (!userId) return null;

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const cache = await lerDadosOffline<{
          profile: { nome?: string; status: string; deleted_at: string | null };
          papeis: Papel[];
        }>("perfil-acesso:" + userId);
        const tokenValido = !!sessionData.session?.expires_at &&
          sessionData.session.expires_at * 1000 > Date.now();
        // Offline só permite continuação de uma conta de professor aprovada.
        // Staff/coordenador e encarregado não recebem permissões offline.
        if (!cache || !tokenValido || cache.dados.profile.status !== "APROVADO" ||
            cache.dados.profile.deleted_at || !cache.dados.papeis.includes("professor")) return null;
        const profile = cache.dados.profile;
        return {
          id: userId, profile, papeis: ["professor"] as Papel[], aprovado: true,
          isAdmin: false, isPedagogico: false, isStaff: false,
          podeImprimirBoletim: false, podeLancarFaltas: false,
          isProfessor: true, isCoordenador: false, podeExportarDocumentos: false,
          isEncarregado: false,
        };
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) throw authError ?? new Error("Sessão não validada.");
      const [{ data: profile, error: profileError }, { data: roles, error: rolesError }] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", userId),
      ]);
      if (profileError) throw profileError;
      if (rolesError) throw rolesError;
      if (!profile) throw new Error("Não foi possível validar o perfil no servidor.");
      const papeis = (roles ?? []).map((r) => r.role as Papel);
      const aprovado = profile.status === "APROVADO" && !profile.deleted_at;
      await guardarDadosOffline("perfil-acesso:" + userId, {
        profile: { nome: profile.nome, status: profile.status, deleted_at: profile.deleted_at ?? null },
        papeis: papeis.filter((p) => p === "professor"),
      });
      const tem = (p: Papel) => aprovado && papeis.includes(p);
      return {
        id: userId, profile, papeis, aprovado,
        isAdmin: tem("admin"),
        isPedagogico: tem("pedagogico"),
        isStaff: tem("admin") || tem("pedagogico"),
        podeImprimirBoletim: tem("admin") || tem("pedagogico"),
        podeLancarFaltas: tem("admin") || tem("coordenador"),
        isProfessor: tem("professor"),
        isCoordenador: tem("coordenador"),
        podeExportarDocumentos: tem("admin") || tem("pedagogico"),
        isEncarregado: tem("encarregado"),
      };
    },
    retry: false,
  });
}

export function useInstituicao() {
  return useQuery({
    queryKey: ["instituicao"],
    queryFn: async () => {
      const { data, error } = await supabase.from("institution_settings").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      if (typeof document !== "undefined" && data) {
        const root = document.documentElement;
        if (data.cor_fundo) root.style.setProperty("--background", data.cor_fundo);
        if (data.cor_texto) root.style.setProperty("--foreground", data.cor_texto);
        if (data.cor_paginas) {
          root.style.setProperty("--card", data.cor_paginas);
          root.style.setProperty("--popover", data.cor_paginas);
        }
        if (data.cor_texto) {
          root.style.setProperty("--card-foreground", data.cor_texto);
          root.style.setProperty("--popover-foreground", data.cor_texto);
        }
      }
      return data;
    },
  });
}

export type Disciplina = { id: string; classe: string; nome: string; extra: boolean; ordem: number };

export function useDisciplinas(classe?: string) {
  return useQuery({
    queryKey: ["disciplinas", classe ?? "all"],
    queryFn: async () => {
      const chave = "disciplinas:" + (classe ?? "all");
      try {
        let q = supabase.from("subjects").select("*").order("extra").order("ordem").order("nome");
        if (classe) q = q.eq("classe", classe);
        const { data, error } = await q;
        if (error) throw error;
        const lista = (data ?? []) as Disciplina[];
        await guardarDadosOffline(chave, lista);
        return lista;
      } catch (error) {
        const cache = await lerDadosOffline<Disciplina[]>(chave);
        if (cache) return cache.dados;
        throw error;
      }
    },
  });
}

export type Aluno = {
  id: number;
  nome: string;
  genero: string;
  classe: string;
  turma: string;
  estado: "Activo" | "Desistente";
};

export function useAlunos(classe?: string) {
  return useQuery({
    queryKey: ["alunos", classe ?? "all"],
    queryFn: async () => {
      const chave = "alunos:" + (classe ?? "all");
      try {
        let q = supabase.from("students").select("id,nome,genero,classe,turma,estado").is("deleted_at", null).order("nome");
        if (classe) q = q.eq("classe", classe);
        let { data, error } = await q;
        // Compatibilidade com bases onde a migração do Lixo ainda não foi aplicada.
        if (error) {
          let fallback = supabase.from("students").select("id,nome,genero,classe,turma,estado").order("nome");
          if (classe) fallback = fallback.eq("classe", classe);
          const result = await fallback;
          data = result.data;
          error = result.error;
        }
        if (error) throw error;
        const lista = ((data ?? []) as Aluno[]).sort((a, b) => a.nome.localeCompare(b.nome, "pt"));
        await guardarDadosOffline(chave, lista);
        return lista;
      } catch (error) {
        const cache = await lerDadosOffline<Aluno[]>(chave);
        if (cache) return cache.dados;
        throw error;
      }
    },
  });
}

export type NotaRow = Nota & { id: string; student_id: number; subject_id: string };

export function useNotasClasse(classe: string) {
  return useQuery({
    queryKey: ["notas", classe, "completo-v2"],
    enabled: !!classe,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const chave = "notas-servidor:" + classe;
      try {
        const alunosIds: number[] = [];
        const tamanhoPaginaAlunos = 500;
        for (let inicio = 0; ; inicio += tamanhoPaginaAlunos) {
          const { data: pagina, error } = await supabase
            .from("students")
            .select("id")
            .eq("classe", classe)
            .order("id", { ascending: true })
            .range(inicio, inicio + tamanhoPaginaAlunos - 1);
          if (error) throw error;
          const idsPagina = (pagina ?? []).map((a) => a.id);
          alunosIds.push(...idsPagina);
          if (idsPagina.length < tamanhoPaginaAlunos) break;
        }
        if (alunosIds.length === 0) {
          await guardarDadosOffline(chave, []);
          return [] as NotaRow[];
        }
        const todasNotas: NotaRow[] = [];
        const tamanhoGrupoAlunos = 100;
        const tamanhoPaginaNotas = 500;
        for (let grupoInicio = 0; grupoInicio < alunosIds.length; grupoInicio += tamanhoGrupoAlunos) {
          const grupoIds = alunosIds.slice(grupoInicio, grupoInicio + tamanhoGrupoAlunos);
          for (let inicio = 0; ; inicio += tamanhoPaginaNotas) {
            const { data: pagina, error } = await supabase
              .from("grades")
              .select("*")
              .in("student_id", grupoIds)
              .order("id", { ascending: true })
              .range(inicio, inicio + tamanhoPaginaNotas - 1);
            if (error) throw error;
            const notasPagina = (pagina ?? []) as NotaRow[];
            todasNotas.push(...notasPagina);
            if (notasPagina.length < tamanhoPaginaNotas) break;
          }
        }
        await guardarDadosOffline(chave, todasNotas);
        return todasNotas;
      } catch (error) {
        const cache = await lerDadosOffline<NotaRow[]>(chave);
        if (cache) return cache.dados;
        throw error;
      }
    },
  });
}

export type FaltaRow = { id: string; student_id: number; trimestre: number; faltas: number };

export function useFaltasClasse(classe: string) {
  return useQuery({
    queryKey: ["faltas", classe],
    enabled: !!classe,
    queryFn: async () => {
      const { data: alunos, error: e1 } = await supabase.from("students").select("id").eq("classe", classe);
      if (e1) throw e1;
      const ids = (alunos ?? []).map((a) => a.id);
      if (!ids.length) return [] as FaltaRow[];
      const { data, error } = await supabase.from("faltas_alunos").select("*").in("student_id", ids);
      if (error) throw error;
      return (data ?? []) as FaltaRow[];
    },
  });
}
