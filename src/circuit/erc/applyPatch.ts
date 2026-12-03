import type { CircuitNetlist } from '../schema/circuitSchema';
import type { CircuitPatch } from '../schema/patchSchema';

export function applyCircuitPatch(baseNetlist: CircuitNetlist, patch: CircuitPatch): CircuitNetlist {
  let components = baseNetlist.components.map((c) => ({ ...c }));
  let nets = baseNetlist.nets.map((n) => ({ ...n, connections: [...n.connections] }));

  for (const op of patch.operations) {
    switch (op.op) {
      case 'modify_component': {
        const target = components.find((c) => c.id === op.id);
        if (!target) {
          throw new Error(`Cannot modify component "${op.id}": component does not exist.`);
        }
        if (op.value !== undefined) target.value = op.value;
        if (op.unit !== undefined) target.unit = op.unit;
        if (op.type !== undefined) target.type = op.type;
        if (op.frequencyHz !== undefined) target.frequencyHz = op.frequencyHz;
        if (op.label !== undefined) target.label = op.label;
        break;
      }
      case 'add_component': {
        if (components.some((c) => c.id === op.component.id)) {
          throw new Error(`Cannot add component "${op.component.id}": id already exists.`);
        }
        components.push({ ...op.component });
        break;
      }
      case 'remove_component': {
        const exists = components.some((c) => c.id === op.id);
        if (!exists) {
          throw new Error(`Cannot remove component "${op.id}": component does not exist.`);
        }
        components = components.filter((c) => c.id !== op.id);
        nets = nets
          .map((n) => ({
            ...n,
            connections: n.connections.filter((conn) => !conn.startsWith(`${op.id}.`)),
          }))
          .filter((n) => n.connections.length > 0);
        break;
      }
      case 'replace_component': {
        const idx = components.findIndex((c) => c.id === op.id);
        if (idx < 0) {
          throw new Error(`Cannot replace component "${op.id}": component does not exist.`);
        }
        components[idx] = { ...op.newComponent };
        if (op.id !== op.newComponent.id) {
          nets = nets.map((n) => ({
            ...n,
            connections: n.connections.map((conn) =>
              conn.startsWith(`${op.id}.`) ? `${op.newComponent.id}.${conn.slice(op.id.length + 1)}` : conn
            ),
          }));
        }
        break;
      }
      case 'add_net': {
        const existing = nets.find((n) => n.name === op.name);
        if (existing) {
          existing.connections = Array.from(new Set([...existing.connections, ...op.connections]));
        } else {
          nets.push({ name: op.name, connections: Array.from(new Set(op.connections)) });
        }
        break;
      }
      case 'remove_net': {
        nets = nets.filter((n) => n.name !== op.name);
        break;
      }
      case 'connect_pin': {
        // Remove pin from any existing net before attaching to target net
        nets = nets
          .map((n) => ({
            ...n,
            connections: n.connections.filter((c) => c !== op.connection),
          }))
          .filter((n) => n.connections.length > 0 || n.name === op.netName);

        const targetNet = nets.find((n) => n.name === op.netName);
        if (targetNet) {
          if (!targetNet.connections.includes(op.connection)) {
            targetNet.connections.push(op.connection);
          }
        } else {
          nets.push({ name: op.netName, connections: [op.connection] });
        }
        break;
      }
      case 'disconnect_pin': {
        nets = nets
          .map((n) =>
            n.name === op.netName
              ? { ...n, connections: n.connections.filter((c) => c !== op.connection) }
              : n
          )
          .filter((n) => n.connections.length > 0);
        break;
      }
    }
  }

  return {
    ...baseNetlist,
    components,
    nets,
    formulas: patch.formulas ?? baseNetlist.formulas,
    explanation: patch.explanation ?? (patch.summary ? `${baseNetlist.explanation || ''} (${patch.summary})`.trim() : baseNetlist.explanation),
  };
}
