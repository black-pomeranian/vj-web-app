// Patch editor: node canvas with pan/zoom, drag-to-connect cables,
// per-node parameter controls and live thumbnails.
//
// Graph shape (shared with the engine):
//   graph = { nodes: Map<id, node>, outId, nextId }
//   node  = { id, type, x, y, params: {…}, inputs: { portId: {n, p} } }
// Ports: texture ins by port id, CV ins by port id, param CV ins as 'p_<paramId>'.
import { NODE_TYPES } from './nodes.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cloneVal = (v) => (Array.isArray(v) ? [...v] : v); // array params must not share references

// does a dropped / picked file satisfy an <input accept>-style spec?
// supports "video/*" (mime prefix), ".obj" (extension), "image/png" (exact mime)
function fileMatchesAccept(file, accept) {
  if (!accept) return true;
  const name = (file.name || '').toLowerCase();
  const type = (file.type || '').toLowerCase();
  return accept.split(',').map((s) => s.trim().toLowerCase()).some((a) => {
    if (!a) return false;
    if (a.endsWith('/*')) return type.startsWith(a.slice(0, -1));
    if (a[0] === '.') return name.endsWith(a);
    return type === a;
  });
}

// ============================================================ (de)serialization
export function serializeGraph(graph, view) {
  return {
    v: 1,
    view: view ? { x: view.x, y: view.y, s: view.s } : undefined,
    outId: graph.outId,
    nextId: graph.nextId,
    nodes: [...graph.nodes.values()].map((n) => ({
      id: n.id, type: n.type, x: Math.round(n.x), y: Math.round(n.y),
      params: { ...n.params }, inputs: { ...n.inputs },
      ...(n.active === false ? { active: false } : {}), // omitted when active (the default)
    })),
  };
}

export function deserializeGraph(data) {
  const nodes = new Map();
  let maxId = 0;
  for (const nd of data.nodes || []) {
    const type = NODE_TYPES[nd.type];
    if (!type) continue;
    const params = {};
    for (const p of type.params) {
      params[p.id] = cloneVal(nd.params && nd.params[p.id] !== undefined ? nd.params[p.id] : p.def);
    }
    nodes.set(nd.id, {
      id: nd.id, type: nd.type, x: nd.x || 0, y: nd.y || 0,
      params, inputs: { ...(nd.inputs || {}) },
      active: nd.active !== false,
    });
    maxId = Math.max(maxId, nd.id);
  }
  let outId = data.outId;
  if (!nodes.has(outId)) {
    outId = [...nodes.values()].find((n) => n.type === 'out')?.id;
  }
  if (outId === undefined) {
    outId = maxId + 1;
    nodes.set(outId, { id: outId, type: 'out', x: 900, y: 200, params: { master: 1 }, inputs: {} });
    maxId = outId;
  }
  // drop dangling connections
  for (const n of nodes.values()) {
    for (const [port, ref] of Object.entries(n.inputs)) {
      if (!ref || !nodes.has(ref.n)) delete n.inputs[port];
    }
  }
  return {
    graph: { nodes, outId, nextId: Math.max(maxId + 1, data.nextId || 1) },
    view: data.view || null,
  };
}

// ============================================================ editor
export class Editor {
  constructor(root, engine, onChange) {
    this.root = root;
    this.engine = engine;
    this.onChange = onChange || (() => {});
    this.graph = { nodes: new Map(), outId: 0, nextId: 1 };
    this.view = { x: 40, y: 40, s: 1 };
    this.selected = new Set(); // ids of selected nodes (multi-select)
    this.drag = null; // {kind:'node'|'pan'|'cable'|'marquee', ...}

    this.world = document.createElement('div');
    this.world.id = 'graphWorld';
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.id = 'cableSvg';
    this.tempPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    this.tempPath.setAttribute('class', 'cable temp');
    this.world.appendChild(this.svg);
    root.appendChild(this.world);

    this.marqueeEl = document.createElement('div'); // Shift+drag rubber-band box
    this.marqueeEl.className = 'marquee';
    root.appendChild(this.marqueeEl);

    this._bindGlobal();
    this._applyView();
  }

  // ---------------------------------------------------------- graph load
  setGraph(graph, view) {
    for (const node of this.graph.nodes.values()) this.engine.disposeNode(node);
    this.graph = graph;
    if (view) this.view = { ...view };
    this.selected = new Set();
    for (const el of [...this.world.querySelectorAll('.node')]) el.remove();
    for (const node of graph.nodes.values()) this._buildNodeDom(node);
    this._applyView();
    this.drawCables();
    this.onChange();
  }

  // ---------------------------------------------------------- node create/delete
  spawn(typeId) {
    const rect = this.root.getBoundingClientRect();
    const x = (rect.width / 2 - this.view.x) / this.view.s - 90 + (Math.random() - 0.5) * 60;
    const y = (rect.height / 2 - this.view.y) / this.view.s - 60 + (Math.random() - 0.5) * 60;
    return this.addNode(typeId, x, y);
  }

  // place a node at a screen point (palette drag-and-drop). Centres the node
  // header roughly under the cursor, converting through the current pan/zoom.
  addNodeAtClient(typeId, clientX, clientY) {
    const wr = this.world.getBoundingClientRect();
    const x = (clientX - wr.left) / this.view.s - 90;
    const y = (clientY - wr.top) / this.view.s - 12;
    return this.addNode(typeId, x, y);
  }

  addNode(typeId, x, y) {
    const type = NODE_TYPES[typeId];
    if (!type) return null;
    const params = {};
    for (const p of type.params) params[p.id] = cloneVal(p.def);
    const node = { id: this.graph.nextId++, type: typeId, x, y, params, inputs: {}, active: true };
    this.graph.nodes.set(node.id, node);
    this._buildNodeDom(node);
    this._selectOnly(node.id);
    this.drawCables();
    this.onChange();
    return node;
  }

  // delete every selected node (Del key / group delete)
  deleteSelected() {
    for (const id of [...this.selected]) this.deleteNode(id);
  }

  // dynamic input ports for a variadic node (e.g. SWITCH): one per connected
  // input plus a trailing spare, so the node grows as you keep patching.
  _variadicPorts(node, type) {
    const pre = type.variadicTex.id, label = type.variadicTex.label || 'IN';
    let max = -1;
    for (const key in node.inputs) {
      if (!key.startsWith(pre) || !node.inputs[key]) continue;
      const n = Number(key.slice(pre.length));
      if (Number.isInteger(n)) max = Math.max(max, n);
    }
    const count = Math.max(2, max + 2); // at least 2 ports, always one free after the last used
    const ports = [];
    for (let i = 0; i < count; i++) ports.push({ id: pre + i, label: `${label} ${i}` });
    return ports;
  }

  // tear down and re-create a node's DOM in place (used when its port set changes)
  rebuildNode(id) {
    const node = this.graph.nodes.get(id);
    if (!node) return;
    node._el?.remove();
    node._thumbCtx = null;
    this._buildNodeDom(node);
    this._applySelectionClasses();
    this.drawCables();
  }

  // remove every placed instance of a node type (used before deleting the type)
  removeNodesOfType(typeId) {
    const ids = [...this.graph.nodes.values()].filter((n) => n.type === typeId).map((n) => n.id);
    for (const id of ids) this.deleteNode(id);
    return ids.length;
  }

  deleteNode(id) {
    const node = this.graph.nodes.get(id);
    if (!node || (NODE_TYPES[node.type] && NODE_TYPES[node.type].noDelete)) return;
    for (const n of this.graph.nodes.values()) {
      for (const [port, ref] of Object.entries(n.inputs)) {
        if (ref && ref.n === id) delete n.inputs[port];
      }
    }
    this.engine.disposeNode(node);
    this.graph.nodes.delete(id);
    node._el?.remove();
    this.selected.delete(id);
    this.drawCables();
    this.onChange();
  }

  // toggle a node between active and bypassed. Bypass semantics live in the
  // engine: source / 3D nodes stop rendering (black), FX / MIX pass their input
  // through, CV nodes output 0.
  toggleActive(id) {
    const node = this.graph.nodes.get(id);
    if (!node || (NODE_TYPES[node.type] && NODE_TYPES[node.type].noDelete)) return;
    node.active = node.active === false;
    const on = node.active !== false;
    if (node._el) {
      node._el.classList.toggle('inactive', !on);
      node._el.querySelector('.node-act')?.classList.toggle('on', on);
    }
    this.onChange();
  }

  // ---------------------------------------------------------- connections
  _wouldCycle(srcId, dstId) {
    if (srcId === dstId) return true;
    const seen = new Set();
    const walk = (id) => {
      if (id === dstId) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      const n = this.graph.nodes.get(id);
      if (!n) return false;
      for (const ref of Object.values(n.inputs)) {
        if (ref && walk(ref.n)) return true;
      }
      return false;
    };
    return walk(srcId);
  }

  connect(srcId, srcPort, dstId, dstPort) {
    if (this._wouldCycle(srcId, dstId)) return false;
    const dst = this.graph.nodes.get(dstId);
    dst.inputs[dstPort] = { n: srcId, p: srcPort };
    // a variadic node grows a new spare port when its last one gets patched
    if (NODE_TYPES[dst.type].variadicTex) this.rebuildNode(dstId);
    else { this._syncCvLinkClasses(dst); this.drawCables(); }
    this.onChange();
    return true;
  }

  disconnect(dstId, dstPort) {
    const dst = this.graph.nodes.get(dstId);
    if (!dst || !dst.inputs[dstPort]) return;
    delete dst.inputs[dstPort];
    if (NODE_TYPES[dst.type].variadicTex) this.rebuildNode(dstId);
    else { this._syncCvLinkClasses(dst); this.drawCables(); }
    this.onChange();
  }

  // ---------------------------------------------------------- DOM build
  _buildNodeDom(node) {
    const type = NODE_TYPES[node.type];
    const el = document.createElement('div');
    el.className = `node cat-${type.category}` + (node.active === false ? ' inactive' : '');
    el.dataset.id = node.id;
    el.style.left = node.x + 'px';
    el.style.top = node.y + 'px';
    el.title = type.desc || '';

    const head = document.createElement('div');
    head.className = 'node-head';
    // active toggle (OUTPUT is always on): bypass = source stops, FX passes input through
    if (!type.noDelete) {
      const act = document.createElement('span');
      act.className = 'node-act' + (node.active === false ? '' : ' on');
      act.title = 'Active — click to bypass';
      act.addEventListener('mousedown', (e) => e.stopPropagation());
      act.addEventListener('click', (e) => { e.stopPropagation(); this.toggleActive(node.id); });
      head.appendChild(act);
    }
    head.insertAdjacentHTML('beforeend', `<span class="node-name">${type.name}</span>`);
    if (!type.noDelete) {
      const x = document.createElement('span');
      x.className = 'node-x';
      x.textContent = '×';
      x.title = 'Delete';
      x.addEventListener('mousedown', (e) => e.stopPropagation());
      x.addEventListener('click', (e) => { e.stopPropagation(); this.deleteNode(node.id); });
      head.appendChild(x);
    }
    el.appendChild(head);

    const body = document.createElement('div');
    body.className = 'node-body';

    for (const port of type.texIns) body.appendChild(this._portRow(node, port, 'tex', 'in'));
    if (type.variadicTex) {
      for (const port of this._variadicPorts(node, type)) body.appendChild(this._portRow(node, port, 'tex', 'in'));
    }
    for (const port of type.objIns) body.appendChild(this._portRow(node, port, 'obj', 'in'));
    for (const port of type.cvIns) body.appendChild(this._portRow(node, port, 'cv', 'in'));
    for (const p of type.params) body.appendChild(this._paramRow(node, p));
    if (type.kind === 'tex' && type.category !== 'out') {
      body.appendChild(this._portRow(node, { id: 'out', label: 'OUT' }, 'tex', 'out'));
    }
    if (type.objOut) body.appendChild(this._portRow(node, { id: 'out', label: 'OUT' }, 'obj', 'out'));
    for (const port of type.cvOuts) body.appendChild(this._portRow(node, port, 'cv', 'out'));
    el.appendChild(body);

    if (type.kind === 'tex' && type.category !== 'out') {
      const thumb = document.createElement('canvas');
      thumb.className = 'node-thumb';
      thumb.width = 96; thumb.height = 54;
      el.appendChild(thumb);
      node._thumbCtx = thumb.getContext('2d');
    }

    // one mousedown handler for the whole node (interactive controls stopPropagation,
    // so they never reach here). Updates the selection, raises the node, and starts
    // a group drag when the header is grabbed.
    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this._selectFromClick(node.id, e.shiftKey);
      this.world.appendChild(el); // raise
      this.drawCables();
      if (e.target.closest('.node-head') && this.selected.has(node.id)) {
        e.preventDefault();
        this._beginNodeDrag(e); // moves all selected nodes together
      }
    });

    // files can be dropped straight onto a node that accepts them (video, 3D model…)
    if (type.onFile) {
      const fileParam = type.params.find((p) => p.type === 'file');
      const accept = (fileParam && fileParam.accept) || 'video/*';
      el.addEventListener('dragover', (e) => {
        if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault(); el.classList.add('dragover');
      });
      el.addEventListener('dragleave', () => el.classList.remove('dragover'));
      el.addEventListener('drop', (e) => {
        if (!e.dataTransfer || !e.dataTransfer.files.length) return;
        e.preventDefault();
        el.classList.remove('dragover');
        const file = [...e.dataTransfer.files].find((f) => fileMatchesAccept(f, accept));
        if (file) {
          this.engine.ensureState(node);
          type.onFile(node, file, this.engine);
          this.refreshNode(node.id);
          this.onChange();
        }
      });
    }

    node._el = el;
    this.world.appendChild(el);
    this._syncCvLinkClasses(node);
  }

  _portRow(node, port, kind, dir) {
    const row = document.createElement('div');
    row.className = `prow p${dir}`;
    const dot = document.createElement('span');
    dot.className = `port ${kind} ${dir}`;
    dot.dataset.node = node.id;
    dot.dataset.port = port.id;
    dot.dataset.kind = kind;
    dot.dataset.dir = dir;
    const label = document.createElement('span');
    label.className = 'plabel';
    label.textContent = port.label;
    if (dir === 'in') { row.append(dot, label); } else { row.append(label, dot); }
    this._bindPort(dot);
    return row;
  }

  _paramRow(node, p) {
    const type = NODE_TYPES[node.type];
    const row = document.createElement('div');
    row.className = 'prow param';
    row.dataset.param = p.id;

    if (p.cv) {
      const dot = document.createElement('span');
      dot.className = 'port cv in';
      dot.dataset.node = node.id;
      dot.dataset.port = 'p_' + p.id;
      dot.dataset.kind = 'cv';
      dot.dataset.dir = 'in';
      this._bindPort(dot);
      row.appendChild(dot);
    }

    const label = document.createElement('label');
    label.textContent = p.label;
    row.appendChild(label);

    const commit = (redraw = false) => {
      if (node.state) node.state.dirty = true;
      if (redraw) this.drawCables();
      this.onChange();
    };

    if (p.type === 'slider') {
      const input = document.createElement('input');
      input.type = 'range';
      input.min = p.min; input.max = p.max; input.step = p.step;
      input.value = node.params[p.id];
      input.addEventListener('mousedown', (e) => e.stopPropagation());
      input.addEventListener('input', () => {
        node.params[p.id] = parseFloat(input.value);
        val.textContent = (+node.params[p.id]).toFixed(2);
        commit();
      });
      const val = document.createElement('span');
      val.className = 'pval';
      val.textContent = (+node.params[p.id]).toFixed(2);
      row.append(input, val);
    } else if (p.type === 'select') {
      const sel = document.createElement('select');
      p.options.forEach((name, i) => {
        const o = document.createElement('option');
        o.value = i; o.textContent = name;
        sel.appendChild(o);
      });
      sel.value = +node.params[p.id] | 0;
      sel.addEventListener('mousedown', (e) => e.stopPropagation());
      sel.addEventListener('change', () => { node.params[p.id] = parseInt(sel.value, 10); commit(); });
      row.appendChild(sel);
    } else if (p.type === 'color') {
      const input = document.createElement('input');
      input.type = 'color';
      input.value = node.params[p.id];
      input.addEventListener('mousedown', (e) => e.stopPropagation());
      input.addEventListener('input', () => { node.params[p.id] = input.value; commit(); });
      row.appendChild(input);
    } else if (p.type === 'toggle') {
      const btn = document.createElement('button');
      btn.className = 'ptoggle' + (node.params[p.id] ? ' on' : '');
      btn.textContent = p.label;
      label.remove();
      btn.addEventListener('mousedown', (e) => e.stopPropagation());
      btn.addEventListener('click', () => {
        node.params[p.id] = !node.params[p.id];
        btn.classList.toggle('on', node.params[p.id]);
        commit();
      });
      row.appendChild(btn);
    } else if (p.type === 'text') {
      const ta = document.createElement('textarea');
      ta.rows = 2;
      ta.value = node.params[p.id] || '';
      ta.addEventListener('mousedown', (e) => e.stopPropagation());
      ta.addEventListener('input', () => { node.params[p.id] = ta.value; commit(); });
      label.remove();
      row.appendChild(ta);
      row.classList.add('wide');
    } else if (p.type === 'file') {
      const btn = document.createElement('button');
      btn.className = 'pfile';
      btn.textContent = node.params[p.id] || p.label;
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = p.accept || 'video/*';
      input.hidden = true;
      input.addEventListener('change', () => {
        const file = input.files[0];
        if (!file) return;
        this.engine.ensureState(node);
        type.onFile(node, file, this.engine);
        btn.textContent = node.params[p.id] || p.label;
        this.onChange();
        input.value = '';
      });
      btn.addEventListener('mousedown', (e) => e.stopPropagation());
      btn.addEventListener('click', () => input.click());
      label.remove();
      row.append(btn, input);
      row.classList.add('wide');
    } else if (p.type === 'steps') {
      const wrap = document.createElement('div');
      wrap.className = 'steps';
      for (let i = 0; i < 8; i++) {
        const c = document.createElement('span');
        c.className = 'step' + (node.params[p.id][i] ? ' on' : '');
        c.addEventListener('mousedown', (e) => e.stopPropagation());
        c.addEventListener('click', () => {
          node.params[p.id][i] = node.params[p.id][i] ? 0 : 1;
          c.classList.toggle('on', !!node.params[p.id][i]);
          this.onChange();
        });
        wrap.appendChild(c);
      }
      label.remove();
      row.appendChild(wrap);
      row.classList.add('wide');
    } else if (p.type === 'action') {
      const btn = document.createElement('button');
      btn.className = 'pfile';
      btn.textContent = p.label;
      btn.addEventListener('mousedown', (e) => e.stopPropagation());
      btn.addEventListener('click', () => {
        this.engine.ensureState(node);
        type.onAction(node, this.engine, btn);
      });
      label.remove();
      row.appendChild(btn);
      row.classList.add('wide');
    }
    return row;
  }

  // refresh control values from node.params (after external changes)
  refreshNode(id) {
    const node = this.graph.nodes.get(id);
    if (!node || !node._el) return;
    const type = NODE_TYPES[node.type];
    for (const p of type.params) {
      const row = node._el.querySelector(`.prow[data-param="${p.id}"]`);
      if (!row) continue;
      if (p.type === 'slider') {
        row.querySelector('input').value = node.params[p.id];
        row.querySelector('.pval').textContent = (+node.params[p.id]).toFixed(2);
      } else if (p.type === 'select') {
        row.querySelector('select').value = +node.params[p.id] | 0;
      } else if (p.type === 'color') {
        row.querySelector('input').value = node.params[p.id];
      } else if (p.type === 'toggle') {
        row.querySelector('.ptoggle').classList.toggle('on', !!node.params[p.id]);
      } else if (p.type === 'file') {
        row.querySelector('.pfile').textContent = node.params[p.id] || p.label;
      } else if (p.type === 'steps') {
        row.querySelectorAll('.step').forEach((c, i) => c.classList.toggle('on', !!node.params[p.id][i]));
      }
    }
  }

  _syncCvLinkClasses(node) {
    if (!node._el) return;
    for (const row of node._el.querySelectorAll('.prow.param')) {
      const pid = row.dataset.param;
      row.classList.toggle('cv-linked', !!node.inputs['p_' + pid]);
    }
  }

  // ---------------------------------------------------------- ports & cables
  _bindPort(dot) {
    dot.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const id = +dot.dataset.node;
      const port = dot.dataset.port;
      const kind = dot.dataset.kind;
      const node = this.graph.nodes.get(id);
      if (dot.dataset.dir === 'in') {
        const ref = node.inputs[port];
        if (ref) {
          // pick the cable up: disconnect and keep dragging from its source
          this.disconnect(id, port);
          this.drag = { kind: 'cable', from: ref, cvKind: kind };
        } else {
          this.drag = { kind: 'cable', to: { n: id, p: port }, cvKind: kind };
        }
      } else {
        this.drag = { kind: 'cable', from: { n: id, p: port }, cvKind: kind };
      }
      this.svg.appendChild(this.tempPath);
      this.tempPath.setAttribute('class', `cable temp ${kind}`);
      this._updateTempCable(e);
    });
    dot.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (dot.dataset.dir === 'in') this.disconnect(+dot.dataset.node, dot.dataset.port);
    });
  }

  _portPos(nodeId, portId, dir) {
    const node = this.graph.nodes.get(nodeId);
    if (!node || !node._el) return null;
    const dot = node._el.querySelector(`.port[data-port="${portId}"][data-dir="${dir}"]`);
    if (!dot) return null;
    const r = dot.getBoundingClientRect();
    const wr = this.world.getBoundingClientRect();
    return {
      x: (r.left + r.width / 2 - wr.left) / this.view.s,
      y: (r.top + r.height / 2 - wr.top) / this.view.s,
    };
  }

  _cablePath(a, b) {
    const dx = Math.max(40, Math.abs(b.x - a.x) * 0.5);
    return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
  }

  drawCables() {
    for (const p of [...this.svg.querySelectorAll('path')]) {
      if (p !== this.tempPath) p.remove();
    }
    for (const node of this.graph.nodes.values()) {
      for (const [port, ref] of Object.entries(node.inputs)) {
        if (!ref) continue;
        const a = this._portPos(ref.n, ref.p, 'out');
        const b = this._portPos(node.id, port, 'in');
        if (!a || !b) continue;
        const t = NODE_TYPES[node.type];
        let kind = 'tex';
        if (port.startsWith('p_') || t.cvIns.some((c) => c.id === port)) kind = 'cv';
        else if (t.objIns.some((o) => o.id === port)) kind = 'obj';
        const d = this._cablePath(a, b);
        const anchor = this.tempPath.parentNode === this.svg ? this.tempPath : null;
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('class', `cable ${kind}`);
        path.setAttribute('d', d);
        path.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          this.disconnect(node.id, port);
        });
        this.svg.insertBefore(path, anchor);
        if (kind === 'tex') {
          // Max-style signal cord: yellow dashes striped over the dark base path
          const stripe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          stripe.setAttribute('class', 'cable tex-stripe');
          stripe.setAttribute('d', d);
          this.svg.insertBefore(stripe, anchor);
        }
      }
    }
  }

  _updateTempCable(e) {
    const wr = this.world.getBoundingClientRect();
    const m = { x: (e.clientX - wr.left) / this.view.s, y: (e.clientY - wr.top) / this.view.s };
    const d = this.drag;
    let a, b;
    if (d.from) { a = this._portPos(d.from.n, d.from.p, 'out'); b = m; }
    else { a = m; b = this._portPos(d.to.n, d.to.p, 'in'); }
    if (a && b) this.tempPath.setAttribute('d', this._cablePath(a, b));
  }

  // ---------------------------------------------------------- global events
  _bindGlobal() {
    this.root.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target === this.root || e.target === this.world || e.target === this.svg) {
        if (e.shiftKey) {
          // Shift+drag on the background = rubber-band selection (adds to current)
          this.drag = { kind: 'marquee', sx: e.clientX, sy: e.clientY, base: new Set(this.selected) };
          this._showMarquee(e.clientX, e.clientY, e.clientX, e.clientY);
        } else {
          this.drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: this.view.x, oy: this.view.y };
          this._clearSelection();
        }
      }
    });

    // palette drag-and-drop: drop a module onto the canvas to place it there
    const NODE_MIME = 'application/x-spanditur-node';
    this.root.addEventListener('dragover', (e) => {
      if (!e.dataTransfer || !e.dataTransfer.types.includes(NODE_MIME)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      this.root.classList.add('drop-target');
    });
    this.root.addEventListener('dragleave', (e) => {
      if (e.target === this.root) this.root.classList.remove('drop-target');
    });
    this.root.addEventListener('drop', (e) => {
      const typeId = e.dataTransfer && e.dataTransfer.getData(NODE_MIME);
      this.root.classList.remove('drop-target');
      if (!typeId || !NODE_TYPES[typeId]) return;
      e.preventDefault();
      this.addNodeAtClient(typeId, e.clientX, e.clientY);
    });

    window.addEventListener('mousemove', (e) => {
      const d = this.drag;
      if (!d) return;
      if (d.kind === 'node') {
        const dx = (e.clientX - d.sx) / this.view.s, dy = (e.clientY - d.sy) / this.view.s;
        for (const id of d.ids) {
          const n = this.graph.nodes.get(id);
          const st = d.starts.get(id);
          if (!n || !st) continue;
          n.x = st.x + dx; n.y = st.y + dy;
          n._el.style.left = n.x + 'px';
          n._el.style.top = n.y + 'px';
        }
        this.drawCables();
      } else if (d.kind === 'pan') {
        this.view.x = d.ox + (e.clientX - d.sx);
        this.view.y = d.oy + (e.clientY - d.sy);
        this._applyView();
      } else if (d.kind === 'marquee') {
        this._showMarquee(d.sx, d.sy, e.clientX, e.clientY);
        this._marqueeSelect(d, e.clientX, e.clientY);
      } else if (d.kind === 'cable') {
        this._updateTempCable(e);
      }
    });

    window.addEventListener('mouseup', (e) => {
      const d = this.drag;
      this.drag = null;
      if (!d) return;
      if (d.kind === 'node') { this.onChange(); return; }
      if (d.kind === 'marquee') { this._hideMarquee(); return; }
      if (d.kind !== 'cable') return;
      this.tempPath.removeAttribute('d');
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.port');
      if (!target || target.dataset.kind !== d.cvKind) { this.drawCables(); return; }
      const tid = +target.dataset.node;
      const tport = target.dataset.port;
      if (d.from && target.dataset.dir === 'in') {
        this.connect(d.from.n, d.from.p, tid, tport);
      } else if (d.to && target.dataset.dir === 'out') {
        this.connect(tid, tport, d.to.n, d.to.p);
      } else {
        this.drawCables();
      }
    });

    this.root.addEventListener('wheel', (e) => {
      e.preventDefault();
      const k = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const s = clamp(this.view.s * k, 0.3, 1.75);
      const kk = s / this.view.s;
      const rect = this.root.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      this.view.x = mx - (mx - this.view.x) * kk;
      this.view.y = my - (my - this.view.y) * kk;
      this.view.s = s;
      this._applyView();
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.selected.size) {
        this.deleteSelected();
      }
    });
  }

  // ---------------------------------------------------------- selection
  _applySelectionClasses() {
    for (const el of this.world.querySelectorAll('.node')) {
      el.classList.toggle('selected', this.selected.has(+el.dataset.id));
    }
  }
  _setSelection(ids) {
    this.selected = new Set(ids);
    this._applySelectionClasses();
  }
  _selectOnly(id) { this._setSelection(id == null ? [] : [id]); }
  _clearSelection() { this._setSelection([]); }
  _toggleSelect(id) {
    const s = new Set(this.selected);
    if (s.has(id)) s.delete(id); else s.add(id);
    this._setSelection(s);
  }
  // click on a node: Shift toggles it; a plain click on an unselected node selects
  // only it, while a plain click on an already-selected node keeps the group (so
  // it can be dragged as a whole).
  _selectFromClick(id, shift) {
    if (shift) this._toggleSelect(id);
    else if (!this.selected.has(id)) this._selectOnly(id);
  }

  // set up a drag that moves every selected node from its current position
  _beginNodeDrag(e) {
    const starts = new Map();
    for (const id of this.selected) {
      const n = this.graph.nodes.get(id);
      if (n) starts.set(id, { x: n.x, y: n.y });
    }
    this.drag = { kind: 'node', ids: [...this.selected], starts, sx: e.clientX, sy: e.clientY };
  }

  // ---------------------------------------------------------- marquee (Shift+drag)
  _showMarquee(x1, y1, x2, y2) {
    const pr = this.root.getBoundingClientRect();
    this.marqueeEl.style.display = 'block';
    this.marqueeEl.style.left = (Math.min(x1, x2) - pr.left) + 'px';
    this.marqueeEl.style.top = (Math.min(y1, y2) - pr.top) + 'px';
    this.marqueeEl.style.width = Math.abs(x2 - x1) + 'px';
    this.marqueeEl.style.height = Math.abs(y2 - y1) + 'px';
  }
  _hideMarquee() { this.marqueeEl.style.display = 'none'; }
  _marqueeSelect(d, curX, curY) {
    const wr = this.world.getBoundingClientRect(), s = this.view.s;
    const wx1 = (Math.min(d.sx, curX) - wr.left) / s, wx2 = (Math.max(d.sx, curX) - wr.left) / s;
    const wy1 = (Math.min(d.sy, curY) - wr.top) / s, wy2 = (Math.max(d.sy, curY) - wr.top) / s;
    const sel = new Set(d.base);
    for (const n of this.graph.nodes.values()) {
      const el = n._el;
      if (!el) continue;
      if (n.x < wx2 && n.x + el.offsetWidth > wx1 && n.y < wy2 && n.y + el.offsetHeight > wy1) sel.add(n.id);
    }
    this._setSelection(sel);
  }

  _applyView() {
    this.world.style.transform = `translate(${this.view.x}px, ${this.view.y}px) scale(${this.view.s})`;
  }
}
