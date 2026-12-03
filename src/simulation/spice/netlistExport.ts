import { parseValueToSI } from '../../circuit/schema/componentLibrary';
import type { CircuitNetlist } from '../../circuit/schema/circuitSchema';

/**
 * Converts a validated CircuitNetlist into a standard SPICE netlist string
 * compatible with ngspice / PySpice / LTspice syntax.
 */
export function netlistToSpice(netlist: CircuitNetlist): string {
  const pinToNode = new Map<string, string>();
  for (const net of netlist.nets) {
    const spiceNode = net.name === netlist.ground ? '0' : net.name;
    for (const conn of net.connections) {
      pinToNode.set(conn, spiceNode);
    }
  }

  const nodeOf = (compId: string, pin: string) => pinToNode.get(`${compId}.${pin}`) ?? '0';
  const lines: string[] = [`* ${netlist.name || 'CircuitAI Generated Netlist'}`];
  const models = new Set<string>();

  for (const comp of netlist.components) {
    if (comp.type === 'ground') continue;
    const si = parseValueToSI(comp.value, comp.unit);

    switch (comp.type) {
      case 'battery':
      case 'dc_source':
        lines.push(`V_${comp.id} ${nodeOf(comp.id, 'positive')} ${nodeOf(comp.id, 'negative')} DC ${si ?? 5}`);
        break;
      case 'ac_source': {
        const freq = comp.frequencyHz ?? netlist.frequencyHz ?? 50;
        lines.push(`V_${comp.id} ${nodeOf(comp.id, 'positive')} ${nodeOf(comp.id, 'negative')} SIN(0 ${si ?? 5} ${freq}) AC ${si ?? 5}`);
        break;
      }
      case 'resistor':
        lines.push(`R_${comp.id} ${nodeOf(comp.id, 'pin1')} ${nodeOf(comp.id, 'pin2')} ${si ?? 1000}`);
        break;
      case 'capacitor':
        lines.push(`C_${comp.id} ${nodeOf(comp.id, 'pin1')} ${nodeOf(comp.id, 'pin2')} ${si ?? 1e-6}`);
        break;
      case 'electrolytic_capacitor':
        lines.push(`C_${comp.id} ${nodeOf(comp.id, 'positive')} ${nodeOf(comp.id, 'negative')} ${si ?? 1e-5}`);
        break;
      case 'inductor':
        lines.push(`L_${comp.id} ${nodeOf(comp.id, 'pin1')} ${nodeOf(comp.id, 'pin2')} ${si ?? 1e-3}`);
        break;
      case 'switch': {
        const closed = ['closed', '1', 'true'].includes(comp.value.trim().toLowerCase());
        lines.push(`R_${comp.id} ${nodeOf(comp.id, 'pin1')} ${nodeOf(comp.id, 'pin2')} ${closed ? 0.05 : 1e8}`);
        break;
      }
      case 'diode':
        lines.push(`D_${comp.id} ${nodeOf(comp.id, 'anode')} ${nodeOf(comp.id, 'cathode')} DMOD`);
        models.add('.model DMOD D(IS=1e-14 N=1)');
        break;
      case 'led':
        lines.push(`D_${comp.id} ${nodeOf(comp.id, 'anode')} ${nodeOf(comp.id, 'cathode')} LEDMOD`);
        models.add('.model LEDMOD D(IS=1e-22 N=2.0)');
        break;
      case 'zener':
        lines.push(`D_${comp.id} ${nodeOf(comp.id, 'anode')} ${nodeOf(comp.id, 'cathode')} ZMOD_${comp.id}`);
        models.add(`.model ZMOD_${comp.id} D(BV=${si ?? 5.1} IBV=5m)`);
        break;
      case 'npn':
        lines.push(`Q_${comp.id} ${nodeOf(comp.id, 'collector')} ${nodeOf(comp.id, 'base')} ${nodeOf(comp.id, 'emitter')} QNPN_${comp.id}`);
        models.add(`.model QNPN_${comp.id} NPN(BF=${si ?? 150})`);
        break;
      case 'pnp':
        lines.push(`Q_${comp.id} ${nodeOf(comp.id, 'collector')} ${nodeOf(comp.id, 'base')} ${nodeOf(comp.id, 'emitter')} QPNP_${comp.id}`);
        models.add(`.model QPNP_${comp.id} PNP(BF=${si ?? 150})`);
        break;
      case 'nmos':
        lines.push(`M_${comp.id} ${nodeOf(comp.id, 'drain')} ${nodeOf(comp.id, 'gate')} ${nodeOf(comp.id, 'source')} ${nodeOf(comp.id, 'source')} NMOS_${comp.id}`);
        models.add(`.model NMOS_${comp.id} NMOS(VTO=${si ?? 2.0})`);
        break;
      case 'pmos':
        lines.push(`M_${comp.id} ${nodeOf(comp.id, 'drain')} ${nodeOf(comp.id, 'gate')} ${nodeOf(comp.id, 'source')} ${nodeOf(comp.id, 'source')} PMOS_${comp.id}`);
        models.add(`.model PMOS_${comp.id} PMOS(VTO=${si ?? -2.0})`);
        break;
      case 'opamp':
        lines.push(
          `E_${comp.id} ${nodeOf(comp.id, 'output')} 0 ${nodeOf(comp.id, 'non_inverting')} ${nodeOf(comp.id, 'inverting')} ${si ?? 100000}`
        );
        break;
      case 'timer555':
        lines.push(
          `X_${comp.id} ${nodeOf(comp.id, 'gnd')} ${nodeOf(comp.id, 'trig')} ${nodeOf(comp.id, 'out')} ${nodeOf(comp.id, 'vcc')} ${nodeOf(comp.id, 'disch')} ${nodeOf(comp.id, 'thresh')} ${nodeOf(comp.id, 'vcc')} NE555`
        );
        break;
      case 'regulator7805':
        lines.push(
          `X_${comp.id} ${nodeOf(comp.id, 'in')} ${nodeOf(comp.id, 'gnd')} ${nodeOf(comp.id, 'out')} LM7805`
        );
        break;
    }
  }

  for (const m of models) lines.push(m);

  const analysisType = netlist.analysisType || (netlist.components.some((c) => c.type === 'ac_source') ? 'ac' : 'dc');
  if (analysisType === 'ac') {
    const f = netlist.frequencyHz || 1000;
    lines.push(`.ac dec 10 ${Math.max(1, f / 100)} ${f * 100}`);
  } else if (analysisType === 'transient') {
    const f = netlist.frequencyHz || 1000;
    const stop = 2 / f;
    lines.push(`.tran ${(stop / 100).toExponential(2)} ${stop.toExponential(2)}`);
  } else {
    lines.push('.op');
  }
  lines.push('.end');
  return lines.join('\n');
}
