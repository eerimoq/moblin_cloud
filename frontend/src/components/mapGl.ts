export const highLow = (value: number): [number, number] => {
  const high = Math.fround(value);
  return [high, value - high];
};

export function glProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (shader) {
      gl.shaderSource(shader, `#version 300 es\n${source}`);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
  }
  gl.linkProgram(program);
  const found = new Map<string, WebGLUniformLocation | null>();
  return {
    use: () => gl.useProgram(program),
    remove: () => gl.deleteProgram(program),
    at: (name: string) => {
      let uniform = found.get(name);
      if (uniform === undefined) {
        uniform = gl.getUniformLocation(program, name);
        found.set(name, uniform);
      }
      return uniform;
    },
  };
}

export function glArray(gl: WebGL2RenderingContext, sizes: number[]) {
  const array = gl.createVertexArray();
  const buffer = gl.createBuffer();
  const stride = sizes.reduce((sum, size) => sum + size, 0) * 4;
  gl.bindVertexArray(array);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  let offset = 0;
  sizes.forEach((size, index) => {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride, offset);
    offset += size * 4;
  });
  gl.bindVertexArray(null);
  return {
    fill: (values: Float32Array) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, values, gl.DYNAMIC_DRAW);
    },
    draw: (mode: number, count: number) => {
      gl.bindVertexArray(array);
      gl.drawArrays(mode, 0, count);
      gl.bindVertexArray(null);
    },
    remove: () => {
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(array);
    },
  };
}
