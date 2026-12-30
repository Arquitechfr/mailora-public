import { expectArgs } from '../args.js';
import { CATALOG } from '../catalog.js';
import { line, UsageError, type Io } from '../io.js';

/** Each script asks `mailora completion suggest`: it stays right after an update. */
const SCRIPTS: Record<string, string> = {
  bash: `_mailora() {
  local IFS=$'\\n'
  COMPREPLY=($(mailora completion suggest -- "\${COMP_WORDS[@]:1:COMP_CWORD}" 2>/dev/null))
  [ \${#COMPREPLY[@]} -eq 0 ] && COMPREPLY=($(compgen -f -- "\${COMP_WORDS[COMP_CWORD]}"))
}
complete -F _mailora mailora
# To keep it: mailora completion bash >> ~/.bashrc`,
  zsh: `#compdef mailora
_mailora() {
  local -a found
  found=("\${(@f)$(mailora completion suggest -- "\${(@)words[2,CURRENT]}" 2>/dev/null)}")
  if [[ -n "\${found[1]}" ]]; then compadd -a found; else _files; fi
}
compdef _mailora mailora
# To keep it: mailora completion zsh >> ~/.zshrc (after compinit)`,
  fish: `function __mailora_suggest
  set -l words (commandline -opc) (commandline -ct)
  mailora completion suggest -- $words[2..-1] 2>/dev/null
end
complete -c mailora -a '(__mailora_suggest)'
# To keep it: mailora completion fish > ~/.config/fish/completions/mailora.fish`,
  powershell: `Register-ArgumentCompleter -Native -CommandName mailora -ScriptBlock {
  param($word, $ast, $position)
  $words = @($ast.CommandElements | Select-Object -Skip 1 | ForEach-Object { $_.ToString() })
  if (-not $word) { $words += '""' }
  mailora completion suggest -- @words 2>$null | ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }
}
# To keep it: mailora completion powershell >> $PROFILE`,
};

/** What can follow the words typed so far. The last one is being typed. */
export function suggest(words: string[]): string[] {
  const typed = (words.at(-1) ?? '').replace(/^""$/, '');
  const [name, ...rest] = words.slice(0, -1);
  // After “--”, the words belong to the program that `mailora run` starts.
  if (words.slice(0, -1).includes('--')) return [];
  const starting = (all: string[]) => all.filter((word) => word.startsWith(typed));
  if (name === undefined) return starting([...CATALOG.map((entry) => entry.name), 'help']);
  const entry = CATALOG.find((known) => known.name === name);
  if (!entry) return [];
  if (typed.startsWith('-')) {
    const flags = (entry.options ?? []).flatMap(([flag]) => flag.match(/--[a-z-]+/g) ?? []);
    return starting([...new Set([...flags, '--json', '--help', ...(entry.group === 'Pass and Drive' ? ['--vault'] : [])])]);
  }
  if (rest.length > 0) return [];
  if (entry.actions) return starting(entry.actions.map(([action]) => action));
  return starting(entry.args?.startsWith('-') ? [] : (entry.args?.match(/[a-z]+(?=[|\]>])/g) ?? []).filter(() => entry.args!.includes('|')));
}

export async function completion(io: Io, argv: string[]): Promise<void> {
  if (argv[0] === 'suggest') {
    for (const word of suggest(argv.slice(argv[1] === '--' ? 2 : 1))) line(io, word);
    return;
  }
  const [shell] = expectArgs(argv, 'shell') as [string];
  if (!Object.hasOwn(SCRIPTS, shell)) throw new UsageError(`Shells: ${Object.keys(SCRIPTS).join(', ')}.`);
  line(io, SCRIPTS[shell]);
}
