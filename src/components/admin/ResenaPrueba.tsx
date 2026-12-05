"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enviarPruebaResena } from "@/actions/resenas-admin";
import type { Servicio } from "@/lib/resenas";

const SERVICIOS: [Servicio, string][] = [
  ["cena", "Cena (21:00)"],
  ["comida", "Comida (14:00)"],
  ["desayuno", "Desayuno (9:30)"],
  ["tarde", "Tarde (17:30)"],
  ["noche", "Última franja (00:30)"],
];

export function ResenaPrueba() {
  const [email, setEmail] = useState("");
  const [idioma, setIdioma] = useState("es");
  const [servicio, setServicio] = useState<Servicio>("cena");
  const [grupo, setGrupo] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setResult(null);
    const res = await enviarPruebaResena({ email, idioma, servicio, grupo });
    setResult(
      res.ok
        ? { ok: true, msg: `Enviado a ${email.trim()}. Mira también la carpeta de spam y la pestaña «Promociones».` }
        : { ok: false, msg: res.error ?? "No se pudo enviar." }
    );
    setLoading(false);
  }

  const field =
    "border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-gray-400";

  return (
    <form onSubmit={enviar} className="space-y-3">
      <p className="text-xs text-gray-500 leading-relaxed">
        Te llega el mismo correo que recibirá el cliente, con «Coran» de nombre. Los enlaces funcionan,
        pero no cuentan como clic ni dan de baja a nadie.
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          type="email"
          required
          placeholder="tu@email.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={`${field} flex-1 min-w-[200px]`}
        />
        <select value={idioma} onChange={(e) => setIdioma(e.target.value)} className={field} aria-label="Idioma">
          <option value="es">Castellano</option>
          <option value="ca">Català</option>
          <option value="en">English</option>
        </select>
        <select
          value={servicio}
          onChange={(e) => setServicio(e.target.value as Servicio)}
          className={field}
          aria-label="Servicio"
        >
          {SERVICIOS.map(([v, label]) => (
            <option key={v} value={v}>{label}</option>
          ))}
        </select>
      </div>
      <div className="flex items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={grupo} onChange={(e) => setGrupo(e.target.checked)} />
          Grupo de 10 (con el enlace para pasar por WhatsApp)
        </label>
        <Button type="submit" size="sm" disabled={loading || !email.trim()}>
          <Send className="h-4 w-4" />
          {loading ? "Enviando…" : "Enviar prueba"}
        </Button>
      </div>
      {result && (
        <p className={`text-sm ${result.ok ? "text-green-700" : "text-red-700"}`} role="status">
          {result.msg}
        </p>
      )}
    </form>
  );
}
