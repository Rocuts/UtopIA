import {
  parseTrialBalanceCSV,
  preprocessTrialBalance,
  type PreprocessedBalance,
} from '@/lib/preprocessing/trial-balance';

/**
 * Balance ficticio, cuadrado en los dos años, para mostrar la pantalla sin
 * datos de la empresa. Pasa por el mismo cálculo que un balance real: el
 * ejemplo no trae cifras escritas a mano que puedan contradecirse.
 */
const EXAMPLE_CSV = `codigo,nombre,nivel,transaccional,Saldo 2024,Saldo 2025
110505,Caja general,Auxiliar,1,12000000,15000000
111005,Bancos cuenta corriente,Auxiliar,1,388000000,453000000
130505,Clientes nacionales,Auxiliar,1,420000000,480000000
135515,Retencion en la fuente,Auxiliar,1,30000000,38000000
143505,Mercancias no fabricadas,Auxiliar,1,350000000,390000000
152405,Maquinaria y equipo,Auxiliar,1,600000000,680000000
159205,Depreciacion acumulada maquinaria,Auxiliar,1,-180000000,-240000000
210505,Bancos nacionales,Auxiliar,1,300000000,260000000
220505,Proveedores nacionales,Auxiliar,1,240000000,265000000
240405,Impuesto de renta vigencia corriente,Auxiliar,1,60000000,75000000
240805,IVA por pagar,Auxiliar,1,45000000,52000000
250505,Salarios por pagar,Auxiliar,1,35000000,40000000
310505,Capital suscrito y pagado,Auxiliar,1,500000000,500000000
370505,Resultados de ejercicios anteriores,Auxiliar,1,308000000,440000000
360505,Utilidad del ejercicio,Auxiliar,1,132000000,184000000
413550,Comercio al por mayor y menor,Auxiliar,1,2850000000,3200000000
417505,Devoluciones en ventas,Auxiliar,1,30000000,40000000
421005,Intereses financieros,Auxiliar,1,9000000,12000000
510506,Sueldos administracion,Auxiliar,1,720000000,780000000
516005,Depreciacion maquinaria,Auxiliar,1,60000000,60000000
529505,Comisiones ventas,Auxiliar,1,150000000,160000000
530520,Intereses bancarios,Auxiliar,1,42000000,38000000
540505,Impuesto de renta y complementarios,Auxiliar,1,85000000,100000000
613550,Costo de venta de mercancias,Auxiliar,1,1640000000,1850000000`;

export function buildExampleBalance(): PreprocessedBalance {
  return preprocessTrialBalance(parseTrialBalanceCSV(EXAMPLE_CSV));
}
