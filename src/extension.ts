
import * as vscode from 'vscode';
import { Buffer } from 'node:buffer';
import { randomBytes } from 'node:crypto';

interface PreviewMessage {
    command: string;
    preset?: string;
}

export function activate(context: vscode.ExtensionContext) {
    const disposable = vscode.commands.registerCommand(
        'shader-preview.openPreview',
        () => {
            const panel = vscode.window.createWebviewPanel(
                'shaderPreview',
                'Shader Preview',
                vscode.ViewColumn.Beside,
                {
                    enableScripts: true
                }
            );

            panel.webview.html = getWebviewContent(panel.webview);

            let vertexUri: vscode.Uri | undefined;
            let fragmentUri: vscode.Uri | undefined;

            const documentWatcher =
                vscode.workspace.onDidChangeTextDocument((event) => {
                    const changedUri = event.document.uri.toString();

                    if (vertexUri?.toString() === changedUri) {
                        void panel.webview.postMessage({
                            command: 'shaderUpdated',
                            target: 'vertex',
                            source: event.document.getText()
                        });
                    }

                    if (fragmentUri?.toString() === changedUri) {
                        void panel.webview.postMessage({
                            command: 'shaderUpdated',
                            target: 'fragment',
                            source: event.document.getText()
                        });
                    }
                });

            context.subscriptions.push(documentWatcher);

            panel.onDidDispose(() => {
                documentWatcher.dispose();
            });

            panel.webview.onDidReceiveMessage(
                async (message: PreviewMessage) => {
                    try {
                        switch (message.command) {
                            case 'selectVertex':
                            case 'selectFragment': {
                                const isVertex =
                                    message.command === 'selectVertex';

                                const files =
                                    await vscode.window.showOpenDialog({
                                        canSelectMany: false,
                                        canSelectFiles: true,
                                        canSelectFolders: false,
                                        openLabel: 'Select Shader',
                                        filters: isVertex
                                            ? {
                                                'Vertex shaders': [
                                                    'vert',
                                                    'glsl'
                                                ],
                                                'All files': ['*']
                                            }
                                            : {
                                                'Fragment shaders': [
                                                    'frag',
                                                    'glsl'
                                                ],
                                                'All files': ['*']
                                            }
                                    });

                                if (!files?.[0]) {
                                    return;
                                }

                                const uri = files[0];
                                const document =
                                    await vscode.workspace.openTextDocument(
                                        uri
                                    );

                                if (isVertex) {
                                    vertexUri = uri;
                                } else {
                                    fragmentUri = uri;
                                }

                                await vscode.window.showTextDocument(
                                    document,
                                    vscode.ViewColumn.One
                                );

                                await panel.webview.postMessage({
                                    command: 'shaderSelected',
                                    target: isVertex
                                        ? 'vertexStatus'
                                        : 'fragmentStatus',
                                    name: uri.path.split('/').pop() ?? 'shader',
                                    source: document.getText()
                                });

                                break;
                            }

                            case 'selectImage': {
                                const files =
                                    await vscode.window.showOpenDialog({
                                        canSelectMany: false,
                                        canSelectFiles: true,
                                        canSelectFolders: false,
                                        openLabel: 'Select Input Image',
                                        filters: {
                                            Images: [
                                                'png',
                                                'jpg',
                                                'jpeg',
                                                'webp',
                                                'bmp'
                                            ]
                                        }
                                    });

                                if (!files?.[0]) {
                                    return;
                                }

                                const uri = files[0];
                                const extension = uri.path
                                    .split('.')
                                    .pop()
                                    ?.toLowerCase();

                                const mimeTypes: Record<string, string> = {
                                    png: 'image/png',
                                    jpg: 'image/jpeg',
                                    jpeg: 'image/jpeg',
                                    webp: 'image/webp',
                                    bmp: 'image/bmp'
                                };

                                const mimeType =
                                    mimeTypes[extension ?? ''];

                                if (!mimeType) {
                                    vscode.window.showErrorMessage(
                                        'Unsupported image format.'
                                    );
                                    return;
                                }

                                const bytes =
                                    await vscode.workspace.fs.readFile(uri);

                                if (bytes.byteLength > 10 * 1024 * 1024) {
                                    vscode.window.showErrorMessage(
                                        'Image is too large. Maximum size is 10 MB.'
                                    );
                                    return;
                                }

                                const data = Buffer.from(bytes).toString(
                                    'base64'
                                );

                                await panel.webview.postMessage({
                                    command: 'imageSelected',
                                    name: uri.path.split('/').pop() ?? 'image',
                                    dataUrl: `data:${mimeType};base64,${data}`
                                });

                                break;
                            }

                            case 'selectPreset': {
                                const presets = [
                                    'checkerboard',
                                    'gradient',
                                    'colors'
                                ];

                                if (!presets.includes(message.preset ?? '')) {
                                    return;
                                }

                                await panel.webview.postMessage({
                                    command: 'presetSelected',
                                    preset: message.preset
                                });

                                break;
                            }
                        }
                    } catch (error) {
                        vscode.window.showErrorMessage(
                            `Shader Preview: ${String(error)}`
                        );
                    }
                }
            );
        }
    );

    context.subscriptions.push(disposable);
}

function getWebviewContent(webview: vscode.Webview): string {
    const nonce = randomBytes(16).toString('base64');

    return /* html */ `
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">

            <meta
                name="viewport"
                content="width=device-width, initial-scale=1.0"
            >

            <meta
                http-equiv="Content-Security-Policy"
                content="
                    default-src 'none';
                    img-src data:;
                    style-src 'unsafe-inline';
                    script-src 'nonce-${nonce}';
                "
            >

            <title>Shader Preview</title>

            <style>
                body {
                    padding: 20px;
                    color: var(--vscode-foreground);
                    font-family: var(--vscode-font-family);
                }

                h2 {
                    font-size: 18px;
                    margin-bottom: 20px;
                }

                .section {
                    margin-bottom: 24px;
                }

                .section-title {
                    font-size: 12px;
                    font-weight: bold;
                    margin-bottom: 10px;
                    text-transform: uppercase;
                    opacity: 0.7;
                }

                .row {
                    display: flex;
                    gap: 10px;
                }

                button,
                select {
                    padding: 8px;
                    color: var(--vscode-foreground);
                    background: var(--vscode-dropdown-background);
                    border: 1px solid var(--vscode-dropdown-border);
                    border-radius: 3px;
                    cursor: pointer;
                    flex: 1;
                    min-width: 0;
                }

                button:hover {
                    background: var(--vscode-button-hoverBackground);
                }

                .preview {
                    width: 100%;
                    aspect-ratio: 4 / 3;
                    background: #181818;
                    border: 1px solid var(--vscode-panel-border);
                }

                canvas {
                    width: 100%;
                    height: 100%;
                    display: block;
                    image-rendering: pixelated;
                }

                .status {
                    font-size: 12px;
                    opacity: 0.7;
                    margin-top: 8px;
                    overflow-wrap: anywhere;
                }
            </style>
        </head>

        <body>
            <h2>Shader Preview</h2>

            <div class="section">
                <div class="section-title">Shaders</div>

                <div class="row">
                    <button id="vertex">Select Vertex</button>
                    <button id="fragment">Select Fragment</button>
                </div>

                <p class="status" id="vertexStatus">
                    No vertex shader selected
                </p>

                <p class="status" id="fragmentStatus">
                    No fragment shader selected
                </p>
            </div>

            <div class="section">
                <div class="section-title">Input Image</div>

                <div class="row">
                    <button id="image">Select Image</button>

                    <select id="preset">
                        <option value="checkerboard">Checkerboard</option>
                        <option value="gradient">Gradient</option>
                        <option value="colors">Color bars</option>
                    </select>
                </div>
            </div>

            <div class="section">
                <div class="section-title">Output · 320 × 240</div>

                <div class="preview">
                    <canvas
                        id="preview"
                        width="320"
                        height="240"
                    ></canvas>
                </div>

                <p class="status" id="status">
                    Select both shaders to begin.
                </p>
            </div>

            <script nonce="${nonce}">
                const vscode = acquireVsCodeApi();

                const canvas = document.getElementById('preview');

                const gl = canvas.getContext('webgl', {
                    alpha: false,
                    antialias: false,
                    preserveDrawingBuffer: true
                });

                const sourceCanvas = document.createElement('canvas');

                sourceCanvas.width = 320;
                sourceCanvas.height = 240;

                const sourceContext = sourceCanvas.getContext('2d');

                const statusElement = document.getElementById('status');

                let vertexSource = '';
                let fragmentSource = '';

                let program = null;
                let programDirty = true;

                let renderTimer = null;

                const texture = gl ? gl.createTexture() : null;
                const vertexBuffer = gl ? gl.createBuffer() : null;

                const vertices = new Float32Array([
                    0,   0,   0,  0, 0,  255, 255, 255, 255,
                    320, 0,   0,  1, 0,  255, 255, 255, 255,
                    0,   240, 0,  0, 1,  255, 255, 255, 255,

                    0,   240, 0,  0, 1,  255, 255, 255, 255,
                    320, 0,   0,  1, 0,  255, 255, 255, 255,
                    320, 240, 0,  1, 1,  255, 255, 255, 255
                ]);

                function setStatus(message) {
                    statusElement.textContent = message;
                }

                function compileShader(type, source) {
                    const shader = gl.createShader(type);

                    if (!shader) {
                        throw new Error('Could not create shader.');
                    }

                    gl.shaderSource(shader, source);
                    gl.compileShader(shader);

                    if (!gl.getShaderParameter(
                        shader,
                        gl.COMPILE_STATUS
                    )) {
                        const error = gl.getShaderInfoLog(shader);

                        gl.deleteShader(shader);

                        throw new Error(
                            error || 'Unknown shader compilation error.'
                        );
                    }

                    return shader;
                }

                function buildProgram() {
                    const vertex = compileShader(
                        gl.VERTEX_SHADER,
                        vertexSource
                    );

                    let fragment;

                    try {
                        fragment = compileShader(
                            gl.FRAGMENT_SHADER,
                            fragmentSource
                        );
                    } catch (error) {
                        gl.deleteShader(vertex);
                        throw error;
                    }

                    const nextProgram = gl.createProgram();

                    if (!nextProgram) {
                        gl.deleteShader(vertex);
                        gl.deleteShader(fragment);

                        throw new Error(
                            'Could not create shader program.'
                        );
                    }

                    gl.attachShader(nextProgram, vertex);
                    gl.attachShader(nextProgram, fragment);
                    gl.linkProgram(nextProgram);

                    gl.deleteShader(vertex);
                    gl.deleteShader(fragment);

                    if (!gl.getProgramParameter(
                        nextProgram,
                        gl.LINK_STATUS
                    )) {
                        const error = gl.getProgramInfoLog(nextProgram);

                        gl.deleteProgram(nextProgram);

                        throw new Error(
                            error || 'Shader linking failed.'
                        );
                    }

                    if (program) {
                        gl.deleteProgram(program);
                    }

                    program = nextProgram;
                    programDirty = false;
                }

                function setAttribute(name, size, offset) {
                    const location = gl.getAttribLocation(
                        program,
                        name
                    );

                    if (location < 0) {
                        return;
                    }

                    const stride = 9 * Float32Array.BYTES_PER_ELEMENT;

                    gl.enableVertexAttribArray(location);

                    gl.vertexAttribPointer(
                        location,
                        size,
                        gl.FLOAT,
                        false,
                        stride,
                        offset * Float32Array.BYTES_PER_ELEMENT
                    );
                }

                function render() {
                    if (
                        !gl ||
                        !texture ||
                        !vertexBuffer ||
                        !sourceContext
                    ) {
                        return;
                    }

                    if (!vertexSource || !fragmentSource) {
                        setStatus('Select both shaders to begin.');
                        return;
                    }

                    if (programDirty) {
                        try {
                            buildProgram();
                        } catch (error) {
                            setStatus(
                                'Shader error: ' + String(error)
                            );
                            return;
                        }
                    }

                    gl.viewport(
                        0,
                        0,
                        canvas.width,
                        canvas.height
                    );

                    gl.clearColor(0.08, 0.08, 0.08, 1);
                    gl.clear(gl.COLOR_BUFFER_BIT);

                    gl.useProgram(program);

                    gl.bindBuffer(
                        gl.ARRAY_BUFFER,
                        vertexBuffer
                    );

                    gl.bufferData(
                        gl.ARRAY_BUFFER,
                        vertices,
                        gl.STATIC_DRAW
                    );

                    try {
                        setAttribute('position', 3, 0);
                        setAttribute('texcoord', 2, 3);
                        setAttribute('color0', 4, 5);

                        const model = new Float32Array([
                            1, 0, 0, 0,
                            0, 1, 0, 0,
                            0, 0, 1, 0,
                            0, 0, 0, 1
                        ]);

                        const projection = new Float32Array([
                            2 / 320, 0,         0, 0,
                            0,      -2 / 240,   0, 0,
                            0,       0,         1, 0,
                            -1,      1,         0, 1
                        ]);

                        const modelLocation = gl.getUniformLocation(
                            program,
                            'Model'
                        );

                        const projectionLocation = gl.getUniformLocation(
                            program,
                            'Projection'
                        );

                        if (modelLocation !== null) {
                            gl.uniformMatrix4fv(
                                modelLocation,
                                false,
                                model
                            );
                        }

                        if (projectionLocation !== null) {
                            gl.uniformMatrix4fv(
                                projectionLocation,
                                false,
                                projection
                            );
                        }

                        gl.activeTexture(gl.TEXTURE0);
                        gl.bindTexture(
                            gl.TEXTURE_2D,
                            texture
                        );

                        gl.texParameteri(
                            gl.TEXTURE_2D,
                            gl.TEXTURE_MIN_FILTER,
                            gl.NEAREST
                        );

                        gl.texParameteri(
                            gl.TEXTURE_2D,
                            gl.TEXTURE_MAG_FILTER,
                            gl.NEAREST
                        );

                        gl.texParameteri(
                            gl.TEXTURE_2D,
                            gl.TEXTURE_WRAP_S,
                            gl.CLAMP_TO_EDGE
                        );

                        gl.texParameteri(
                            gl.TEXTURE_2D,
                            gl.TEXTURE_WRAP_T,
                            gl.CLAMP_TO_EDGE
                        );

                        gl.pixelStorei(
                            gl.UNPACK_FLIP_Y_WEBGL,
                            false
                        );

                        gl.texImage2D(
                            gl.TEXTURE_2D,
                            0,
                            gl.RGBA,
                            gl.RGBA,
                            gl.UNSIGNED_BYTE,
                            sourceCanvas
                        );

                        const textureLocation = gl.getUniformLocation(
                            program,
                            'Texture'
                        );

                        if (textureLocation !== null) {
                            gl.uniform1i(textureLocation, 0);
                        }

                        gl.drawArrays(
                            gl.TRIANGLES,
                            0,
                            6
                        );

                        setStatus(
                            'Shader compiled successfully · 320 × 240'
                        );
                    } catch (error) {
                        setStatus(
                            'Rendering error: ' + String(error)
                        );
                    }
                }

                function scheduleRender() {
                    clearTimeout(renderTimer);

                    renderTimer = setTimeout(render, 120);
                }

                function drawPreset(name) {
                    if (!sourceContext) {
                        setStatus('Could not create input canvas.');
                        return;
                    }

                    const width = sourceCanvas.width;
                    const height = sourceCanvas.height;

                    sourceContext.clearRect(
                        0,
                        0,
                        width,
                        height
                    );

                    if (name === 'checkerboard') {
                        const size = 16;

                        for (let y = 0; y < height; y += size) {
                            for (let x = 0; x < width; x += size) {
                                const light =
                                    ((x / size) + (y / size)) % 2 === 0;

                                sourceContext.fillStyle =
                                    light ? '#eeeeee' : '#333333';

                                sourceContext.fillRect(
                                    x,
                                    y,
                                    size,
                                    size
                                );
                            }
                        }
                    }

                    if (name === 'gradient') {
                        const gradient =
                            sourceContext.createLinearGradient(
                                0,
                                0,
                                width,
                                height
                            );

                        gradient.addColorStop(0, '#ff0000');
                        gradient.addColorStop(0.5, '#00ff00');
                        gradient.addColorStop(1, '#0000ff');

                        sourceContext.fillStyle = gradient;

                        sourceContext.fillRect(
                            0,
                            0,
                            width,
                            height
                        );
                    }

                    if (name === 'colors') {
                        const colors = [
                            '#ffffff',
                            '#ffff00',
                            '#00ffff',
                            '#00ff00',
                            '#ff00ff',
                            '#ff0000',
                            '#0000ff'
                        ];

                        const barWidth = width / colors.length;

                        colors.forEach((color, index) => {
                            sourceContext.fillStyle = color;

                            sourceContext.fillRect(
                                index * barWidth,
                                0,
                                barWidth,
                                height
                            );
                        });
                    }

                    scheduleRender();
                }

                function drawImage(dataUrl) {
                    const image = new Image();

                    image.onload = () => {
                        if (!sourceContext) {
                            return;
                        }

                        const scale = Math.min(
                            sourceCanvas.width / image.width,
                            sourceCanvas.height / image.height
                        );

                        const width = image.width * scale;
                        const height = image.height * scale;

                        const x = (sourceCanvas.width - width) / 2;
                        const y = (sourceCanvas.height - height) / 2;

                        sourceContext.fillStyle = '#181818';

                        sourceContext.fillRect(
                            0,
                            0,
                            sourceCanvas.width,
                            sourceCanvas.height
                        );

                        sourceContext.drawImage(
                            image,
                            x,
                            y,
                            width,
                            height
                        );

                        scheduleRender();
                    };

                    image.onerror = () => {
                        setStatus('Could not load input image.');
                    };

                    image.src = dataUrl;
                }

                document
                    .getElementById('vertex')
                    .addEventListener('click', () => {
                        vscode.postMessage({
                            command: 'selectVertex'
                        });
                    });

                document
                    .getElementById('fragment')
                    .addEventListener('click', () => {
                        vscode.postMessage({
                            command: 'selectFragment'
                        });
                    });

                document
                    .getElementById('image')
                    .addEventListener('click', () => {
                        vscode.postMessage({
                            command: 'selectImage'
                        });
                    });

                document
                    .getElementById('preset')
                    .addEventListener('change', (event) => {
                        vscode.postMessage({
                            command: 'selectPreset',
                            preset: event.target.value
                        });
                    });

                window.addEventListener('message', (event) => {
                    const message = event.data;

                    if (message.command === 'shaderSelected') {
                        document.getElementById(
                            message.target
                        ).textContent = message.name;

                        if (message.target === 'vertexStatus') {
                            vertexSource = message.source;
                        }

                        if (message.target === 'fragmentStatus') {
                            fragmentSource = message.source;
                        }

                        programDirty = true;
                        scheduleRender();
                    }

                    if (message.command === 'shaderUpdated') {
                        if (message.target === 'vertex') {
                            vertexSource = message.source;
                        }

                        if (message.target === 'fragment') {
                            fragmentSource = message.source;
                        }

                        programDirty = true;
                        scheduleRender();
                    }

                    if (message.command === 'imageSelected') {
                        document.getElementById('preset').value = '';

                        drawImage(message.dataUrl);

                        setStatus('Input image: ' + message.name);
                    }

                    if (message.command === 'presetSelected') {
                        drawPreset(message.preset);

                        setStatus('Input preset: ' + message.preset);
                    }
                });

                if (!gl) {
                    setStatus(
                        'WebGL 1 is not supported by this environment.'
                    );
                } else if (!sourceContext || !texture || !vertexBuffer) {
                    setStatus(
                        'Could not initialize the preview renderer.'
                    );
                } else {
                    drawPreset('checkerboard');
                }
            </script>
        </body>
        </html>
    `;
}

export function deactivate() { }
