"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Delete } from "lucide-react";
import { entrarSala } from "@/actions/sala";

const TECLAS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "borrar"];

/** Entrada de los camareros al planning con el PIN del bar (iPad de sala). */
export default function SalaPinPage() {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);

  async function entrar(valor: string) {
    if (valor.length < 4) {
      setError("El PIN tiene al menos 4 números.");
      return;
    }
    setEntrando(true);
    setError(null);
    const r = await entrarSala(valor);
    setEntrando(false);
    if (r.ok) {
      router.replace("/admin/planning");
      return;
    }
    setPin("");
    setError(
      r.error === "bloqueado"
        ? "Demasiados intentos. Espera 15 minutos."
        : r.error === "sin_pin"
          ? "Todavía no hay PIN de sala. Lo pone Coran en Ajustes."
          : "PIN incorrecto.",
    );
  }

  function tecla(t: string) {
    if (entrando) return;
    setError(null);
    if (t === "borrar") setPin((p) => p.slice(0, -1));
    else if (t && pin.length < 8) setPin((p) => p + t);
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="w-full max-w-xs text-center">
        <h1 className="text-xl font-semibold">Corte de Manga · Sala</h1>
        <p className="mt-1 text-sm text-gray-500">Mete el PIN del bar para abrir el planning</p>

        <div className="mt-6 flex justify-center gap-3" aria-live="polite" aria-label={`${pin.length} números escritos`}>
          {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
            <span key={i} className={`h-4 w-4 rounded-full border-2 ${i < pin.length ? "border-gray-900 bg-gray-900" : "border-gray-300"}`} />
          ))}
        </div>
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}

        <div className="mt-6 grid grid-cols-3 gap-3">
          {TECLAS.map((t, i) =>
            t === "" ? (
              <span key={i} />
            ) : (
              <button
                key={i}
                type="button"
                onClick={() => tecla(t)}
                aria-label={t === "borrar" ? "Borrar" : t}
                className="h-16 rounded-2xl bg-white border border-gray-200 text-2xl font-medium text-gray-900 active:bg-gray-100 flex items-center justify-center"
              >
                {t === "borrar" ? <Delete className="h-6 w-6" /> : t}
              </button>
            ),
          )}
        </div>
        <button
          type="button"
          onClick={() => entrar(pin)}
          disabled={entrando || pin.length < 4}
          className="mt-4 h-14 w-full rounded-2xl bg-gray-900 text-lg font-medium text-white disabled:opacity-40"
        >
          {entrando ? "Entrando…" : "Entrar"}
        </button>
        <a href="/admin/login" className="mt-6 inline-block text-sm text-gray-500 underline">Entrar como administrador</a>
      </div>
    </div>
  );
}
