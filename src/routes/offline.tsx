import { createFileRoute, Link } from "@tanstack/react-router";
import { WifiOff, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/offline")({
  head: () => ({
    meta: [
      { title: "Sem ligação — Colégio N.º 5002" },
      { name: "description", content: "Informações sobre o acesso offline ao sistema escolar." },
    ],
  }),
  component: OfflinePage,
});

function OfflinePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-10">
      <section className="w-full max-w-lg rounded-xl border bg-card p-6 text-center shadow-sm">
        <WifiOff className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
        <h1 className="text-2xl font-semibold">Está sem ligação à internet</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Não é possível iniciar uma sessão nova, validar uma conta ou recuperar uma palavra-passe
          sem ligação à internet. Se o sistema já estava aberto quando a ligação caiu, poderá
          continuar a consultar os dados que já tinham sido carregados neste dispositivo.
        </p>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Os perfis administrativos podem guardar rascunhos de notas localmente quando a página
          já está aberta e os dados necessários foram carregados. Os professores ainda precisam
          de validação online do tempo de acesso antes de guardar notas.
        </p>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Os rascunhos ficam apenas neste dispositivo. Quando a ligação regressar, o servidor
          voltará a validar as permissões antes de aceitar a sincronização. Não limpe os dados
          do navegador enquanto existirem notas pendentes.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <Button onClick={() => window.location.reload()}>
            <RefreshCw className="mr-2 h-4 w-4" /> Tentar novamente
          </Button>
          <Button asChild variant="outline">
            <Link to="/auth">Ir para iniciar sessão</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}
