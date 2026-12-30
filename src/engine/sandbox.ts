// Caixa de areia dos plugins: um interpretador de JavaScript separado (QuickJS), dentro de um Worker.
// O código do plugin não vê a página, a rede, os arquivos nem o relógio do programa: só o projeto que recebe e a função `note`.
import variant from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant, shouldInterruptAfterDeadline } from 'quickjs-emscripten-core';

export const MOST_TIME = 5000, MOST_MEMORY = 128 * 1024 * 1024, MOST_ANSWER = 64 * 1024 * 1024, MOST_NOTES = 20, LONGEST_NOTE = 300;
export interface Ran { result: string; notes: string[] }

export async function runSandboxed(code: string, input: string, time = MOST_TIME): Promise<Ran> {
  const quick = await newQuickJSWASMModuleFromVariant(variant), runtime = quick.newRuntime(), notes: string[] = [];
  runtime.setMemoryLimit(MOST_MEMORY);
  runtime.setMaxStackSize(512 * 1024);
  runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + time));
  const vm = runtime.newContext();
  try {
    vm.newFunction('note', v => { if (notes.length < MOST_NOTES) notes.push(vm.getString(v).slice(0, LONGEST_NOTE)); }).consume(f => vm.setProp(vm.global, 'note', f));
    vm.newString(input).consume(s => vm.setProp(vm.global, '__input', s));
    const open = (got: ReturnType<typeof vm.evalCode>) => {
      if (!got.error) return got.value;
      const why: unknown = got.error.consume(e => vm.dump(e)), text = why && typeof why === 'object' ? `${(why as Error).name}: ${(why as Error).message}` : String(why);
      throw new Error(/interrupted/.test(text) ? 'demorou demais' : /out of memory/.test(text) || text === 'null' ? 'usou memória demais' : text.slice(0, 300));
    };
    const run = (source: string, name: string) => open(vm.evalCode(source, name));
    // A entrada sai do global antes de o plugin rodar; JSON é guardado antes, para o plugin não poder trocar o que vale na volta.
    run('globalThis.__call = (({ parse, stringify }, input) => run => stringify(run(...parse(input))))({ parse: JSON.parse, stringify: JSON.stringify }, __input); delete globalThis.__input;', 'flipcut').dispose();
    const call = vm.getProp(vm.global, '__call');
    try {
      run('delete globalThis.__call', 'flipcut').dispose();
      run(code, 'plugin').dispose();
      const entry = run("typeof run === 'function' ? run : null", 'flipcut');
      try {
        if (vm.typeof(entry) !== 'function') throw new Error('não tem a função run');
        return open(vm.callFunction(call, vm.undefined, entry)).consume(v => {
          if (vm.typeof(v) !== 'string') throw new Error('não devolveu o projeto');
          const result = vm.getString(v);
          if (result.length > MOST_ANSWER) throw new Error('devolveu dados demais');
          return { result, notes };
        });
      } finally { entry.dispose(); }
    } finally { call.dispose(); }
  } finally { try { vm.dispose(); runtime.dispose(); } catch { /* interrompido no meio: o Worker é descartado */ } }
}
