// WebGPU plumbing: device, HDR target, three pipelines, per-frame encoding.
import { COMMON_WGSL, SCENE_WGSL } from './shader-scene.js';
import { ENTITIES_WGSL } from './shader-entities.js';
import { POST_WGSL } from './shader-post.js';

export const MAX_INST = 4096;
export const INST_FLOATS = 16; // must match Inst struct (64 bytes)

export class Gpu {
  async init(canvas) {
    if (!navigator.gpu) throw new Error('WebGPU is not available in this browser. Try Chrome or Edge.');
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('No WebGPU adapter found.');
    this.device = await adapter.requestDevice();
    this.device.addEventListener('uncapturederror', (e) => console.error('[webgpu]', e.error.message));
    this.canvas = canvas;
    this.ctx = canvas.getContext('webgpu');
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.ctx.configure({ device: this.device, format: this.format, alphaMode: 'opaque' });

    this.uni = this.device.createBuffer({ size: 5 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.instBuf = this.device.createBuffer({ size: MAX_INST * INST_FLOATS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.sampler = this.device.createSampler({ magFilter: 'linear', minFilter: 'linear' });

    const mk = (code, label) => this.device.createShaderModule({ code: COMMON_WGSL + code, label });
    const sceneMod = mk(SCENE_WGSL, 'scene');
    const entMod = mk(ENTITIES_WGSL, 'entities');
    const postMod = mk(POST_WGSL, 'post');
    for (const m of [sceneMod, entMod, postMod]) {
      m.getCompilationInfo().then((info) => {
        for (const msg of info.messages) {
          if (msg.type === 'error') console.error(`[wgsl:${m.label}] ${msg.lineNum}:${msg.linePos} ${msg.message}`);
        }
      });
    }

    this.scenePipe = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: sceneMod, entryPoint: 'vs' },
      fragment: { module: sceneMod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list' },
    });
    this.entPipe = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: entMod, entryPoint: 'vs' },
      fragment: {
        module: entMod,
        entryPoint: 'fs',
        targets: [{
          format: 'rgba16float',
          blend: {
            color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
          },
        }],
      },
      primitive: { topology: 'triangle-strip' },
    });
    this.postPipe = this.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: postMod, entryPoint: 'vs' },
      fragment: { module: postMod, entryPoint: 'fs', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list' },
    });
    this.resize();
    return this;
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(8, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(8, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width === w && this.canvas.height === h && this.hdr) return;
    this.canvas.width = w;
    this.canvas.height = h;
    if (this.hdr) this.hdr.destroy();
    this.hdr = this.device.createTexture({
      size: [w, h],
      format: 'rgba16float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.hdrView = this.hdr.createView();
    this.sceneBG = this.device.createBindGroup({
      layout: this.scenePipe.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.uni } }],
    });
    this.entBG = this.device.createBindGroup({
      layout: this.entPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uni } },
        { binding: 1, resource: { buffer: this.instBuf } },
      ],
    });
    this.postBG = this.device.createBindGroup({
      layout: this.postPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uni } },
        { binding: 2, resource: this.hdrView },
        { binding: 3, resource: this.sampler },
      ],
    });
  }

  frame(uniforms, instData, instCount) {
    this.device.queue.writeBuffer(this.uni, 0, uniforms);
    if (instCount > 0) this.device.queue.writeBuffer(this.instBuf, 0, instData, 0, instCount * INST_FLOATS);
    const enc = this.device.createCommandEncoder();
    const p1 = enc.beginRenderPass({
      colorAttachments: [{ view: this.hdrView, loadOp: 'clear', clearValue: { r: 0, g: 0, b: 0, a: 1 }, storeOp: 'store' }],
    });
    p1.setPipeline(this.scenePipe);
    p1.setBindGroup(0, this.sceneBG);
    p1.draw(3);
    if (instCount > 0) {
      p1.setPipeline(this.entPipe);
      p1.setBindGroup(0, this.entBG);
      p1.draw(4, instCount);
    }
    p1.end();
    const p2 = enc.beginRenderPass({
      colorAttachments: [{ view: this.ctx.getCurrentTexture().createView(), loadOp: 'clear', clearValue: { r: 0, g: 0, b: 0, a: 1 }, storeOp: 'store' }],
    });
    p2.setPipeline(this.postPipe);
    p2.setBindGroup(0, this.postBG);
    p2.draw(3);
    p2.end();
    this.device.queue.submit([enc.finish()]);
  }
}
