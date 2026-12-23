/**
 * Shadows lean on the GPU comparing depths as it samples. Some WebGL layers accept that and quietly answer "in shadow"
 * every time (Apple's iOS simulator does), which would switch the key light off. One pixel at start-up settles it.
 */
export function comparesDepth(gl: WebGL2RenderingContext): boolean {
  const shader = (type: number, src: string): WebGLShader => { const s = gl.createShader(type)!; gl.shaderSource(s, `#version 300 es\nprecision highp float; precision highp sampler2DShadow;\n${src}`); gl.compileShader(s); return s; };
  const vs = shader(gl.VERTEX_SHADER, 'void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }');
  const fs = shader(gl.FRAGMENT_SHADER, 'uniform sampler2DShadow t; out vec4 c; void main() { c = vec4(texture(t, vec3(0.5, 0.5, 0.25))); }');
  const program = gl.createProgram()!, depth = gl.createTexture(), colour = gl.createTexture(), a = gl.createFramebuffer(), b = gl.createFramebuffer(), px = new Uint8Array(4);
  gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, colour); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1);
  gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colour, 0);
  gl.bindTexture(gl.TEXTURE_2D, depth); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 4, 4);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  gl.bindFramebuffer(gl.FRAMEBUFFER, a); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers([gl.NONE]); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.viewport(0, 0, 1, 1); gl.disable(gl.DEPTH_TEST); gl.useProgram(program); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(null); gl.bindTexture(gl.TEXTURE_2D, null);
  gl.deleteFramebuffer(a); gl.deleteFramebuffer(b); gl.deleteTexture(depth); gl.deleteTexture(colour); gl.deleteProgram(program); gl.deleteShader(vs); gl.deleteShader(fs);
  return px[0]! > 128;
}
