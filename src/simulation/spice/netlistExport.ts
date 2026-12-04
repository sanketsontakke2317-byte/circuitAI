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
          `X_${comp.id} ${nodeOf(comp.id, 'gnd')} ${nodeOf(comp.id, 'trig')} ${nodeOf(comp.id, 'out')} ${nodeOf(comp.id, 'reset')} ${nodeOf(comp.id, 'ctrl')} ${nodeOf(comp.id, 'thresh')} ${nodeOf(comp.id, 'disch')} ${nodeOf(comp.id, 'vcc')} NE555`
        );
        models.add([
          '.subckt NE555 gnd trig out reset ctrl thresh disch vcc',
          'R_div1 vcc ctrl 5k',
          'R_div2 ctrl third 5k',
          'R_div3 third gnd 5k',
          '* Smooth behavioral SR latch state node q (0V = discharge/low, 1V = charge/high)',
          'C_q q gnd 100n IC=1',
          'R_q q gnd 1e9',
          'B_latch q gnd I = 1e-3 * ((0.5*(1+tanh(25*(V(reset,gnd)-0.7))))*(0.5*(1+tanh(25*(V(third,gnd)-V(trig,gnd)))))*(1-V(q,gnd)) - ((1-0.5*(1+tanh(25*(V(reset,gnd)-0.7)))) + (0.5*(1+tanh(25*(V(thresh,gnd)-V(ctrl,gnd)))))*(1-0.5*(1+tanh(25*(V(third,gnd)-V(trig,gnd))))))*V(q,gnd))',
          'B_out out_int gnd V = V(vcc,gnd) * (0.5*(1+tanh(15*(V(q,gnd)-0.5)))) * (0.5*(1+tanh(15*(V(reset,gnd)-0.7))))',
          'R_out out_int out 25',
          'B_dis disch gnd I = V(disch,gnd) * (1e-8 + 0.05 * (0.5 * (1 + tanh(15 * (0.35 - V(q,gnd))))))',
          '.ends NE555',
          '.options reltol=0.01 itl4=100',
        ].join('\n'));
        break;
      case 'regulator7805':
        lines.push(
          `X_${comp.id} ${nodeOf(comp.id, 'in')} ${nodeOf(comp.id, 'gnd')} ${nodeOf(comp.id, 'out')} LM7805`
        );
        models.add([
          '.subckt LM7805 in gnd out',
          'R_quiescent in gnd 1k',
          'B_reg out_int gnd V = min(5.0, max(0, V(in,gnd) - 2.0))',
          'R_ser out_int out 0.05',
          '.ends LM7805',
        ].join('\n'));
        break;
      case 'and_gate':
      case 'or_gate':
      case 'not_gate':
      case 'nand_gate':
      case 'nor_gate':
      case 'xor_gate': {
        const vdd = si ?? 5;
        const nVcc = nodeOf(comp.id, 'vcc') !== '0' ? nodeOf(comp.id, 'vcc') : '0';
        const nGnd = nodeOf(comp.id, 'gnd') !== '0' ? nodeOf(comp.id, 'gnd') : '0';
        if (comp.type === 'not_gate') {
          lines.push(
            `B_${comp.id} ${nodeOf(comp.id, 'out')} ${nGnd} V = (V(${nodeOf(comp.id, 'in')},${nGnd}) < ${vdd / 2}) ? ${vdd} : 0`
          );
        } else {
          const a = `V(${nodeOf(comp.id, 'in1')},${nGnd}) > ${vdd / 2}`;
          const b = `V(${nodeOf(comp.id, 'in2')},${nGnd}) > ${vdd / 2}`;
          const expr =
            comp.type === 'and_gate'
              ? `(${a} && ${b}) ? ${vdd} : 0`
              : comp.type === 'or_gate'
              ? `(${a} || ${b}) ? ${vdd} : 0`
              : comp.type === 'nand_gate'
              ? `(${a} && ${b}) ? 0 : ${vdd}`
              : comp.type === 'nor_gate'
              ? `(${a} || ${b}) ? 0 : ${vdd}`
              : `((${a}) != (${b})) ? ${vdd} : 0`;
          lines.push(`B_${comp.id} ${nodeOf(comp.id, 'out')} ${nGnd} V = ${expr}`);
        }
        if (nVcc !== '0') {
          lines.push(`R_${comp.id}_pwr ${nVcc} ${nGnd} 10k`);
        }
        break;
      }
    }
  }

  for (const m of models) lines.push(m);

  const analysisType = netlist.analysisType || (netlist.components.some((c) => c.type === 'ac_source') ? 'ac' : 'dc');
  if (analysisType === 'ac') {
    const f = netlist.frequencyHz || 1000;
    lines.push(`.ac dec 10 ${Math.max(1, f / 100)} ${f * 100}`);
  } else if (analysisType === 'transient') {
    const has555 = netlist.components.some((c) => c.type === 'timer555');
    const f = netlist.frequencyHz || (has555 ? 1.4 : 1000);
    const stop = has555 ? Math.min(6, Math.max(0.01, 4 / Math.max(0.1, f))) : 2 / Math.max(0.1, f);
    lines.push(`.tran ${(stop / 300).toExponential(2)} ${stop.toExponential(2)} uic`);
  } else {
    lines.push('.op');
  }
  lines.push('.end');
  return lines.join('\n');
}
