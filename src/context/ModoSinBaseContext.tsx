'use client';

import { createContext, useContext, type ReactNode } from 'react';

const Contexto = createContext(false);

/** Lo fija el servidor en el layout raíz: la variable no viaja al navegador. */
export function ModoSinBaseProvider({ activo, children }: { activo: boolean; children: ReactNode }) {
  return <Contexto.Provider value={activo}>{children}</Contexto.Provider>;
}

/** `true` en la versión de pruebas sin base de datos. */
export const useModoSinBase = () => useContext(Contexto);
