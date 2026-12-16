import { conexoesSse } from '@/lib/conexoes-sse';
import { getInternalSocket } from '@/lib/node-socket';

export async function GET(request: Request) {
  const origem = new URL(request.url).searchParams.get('origem');
  const canal = origem === 'historico' ? 'historicos' : origem === 'painel' ? 'paineis' : null;
  const socket = getInternalSocket();

  let cleanupFn: ((closeController?: boolean) => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();
      let isClosed = false;
      if (canal) conexoesSse[canal]++;

      const onMessage = (data: string) => {
        if (isClosed) return;
        try {
          const payload = JSON.stringify({
            message: data.toString(),
            timestamp: new Date().toISOString()
          });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        } catch (_err) {
          console.error("Erro ao enviar dados para o browser:", _err);
          cleanup(false);
        }
      };
      // ✅ closeController=true só quando a gente fecha ativamente
      // ✅ closeController=false quando o browser já fechou (cancel)
      const cleanup = (closeController = true) => {
        if (isClosed) return;
        isClosed = true;
        if (canal) conexoesSse[canal]--;
        request.signal.removeEventListener("abort", desconectar);
        socket.off('message', onMessage);
        socket.off('close', cleanup);
        socket.off('error', cleanup);
        if (closeController) {
          try { controller.close(); } catch {}
        }
      };

      const desconectar = () => cleanup();
      cleanupFn = cleanup;
      if (request.signal.aborted) return cleanup();
      request.signal.addEventListener("abort", desconectar, { once: true });

      socket.on('message', onMessage);
      socket.on('close', cleanup);
      socket.on('error', cleanup);
    },

    cancel(reason) {
      void reason;
      cleanupFn?.(false); // ✅ não tenta fechar o controller — browser já fechou
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}
