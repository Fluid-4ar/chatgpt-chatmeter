"""Run with Python tiktoken and Node 20+. No network or chat data used."""
import hashlib, json, os, random, shutil, subprocess, tempfile
from pathlib import Path
import tiktoken

root = Path(__file__).resolve().parents[1]
url = "https://openaipublic.blob.core.windows.net/encodings/o200k_base.tiktoken"
with tempfile.TemporaryDirectory() as tmp:
    shutil.copyfile(root/'data/o200k_base.tiktoken', Path(tmp)/hashlib.sha1(url.encode()).hexdigest())
    os.environ["TIKTOKEN_CACHE_DIR"] = tmp
    enc = tiktoken.get_encoding("o200k_base")

rng = random.Random(1977)
parts = ["你好，世界。", "日本語カナ", "한국어", "مرحبا", "नमस्ते", " e\u0301", "ÆØÅ", "é", "\U0001f680", "\U0001f469\u200d\U0001f4bb", "ABC", "1234567", "end", " JSON", "'t", "'LL", "i'M", "N'T", "\r\n", "  ", "\u00a0", "\u0085", "\u2028", "\ufeff", "\t", "\n\n", "<|endoftext|>", "\x60\x60\x60py\n", " def f(x):", "**", "://", "/\n", "{}", "x = 2**16", "\\frac{x}{y}", "\x00"]
cases = ["", "Hello, world!", "统计本聊天已使用了多长，还剩多长", "a"*8001, "中"*5000, " "*32001, "!"*4001, "\n"*2000, "0123456789"*1000, '甲\n乙\r\n丙', "hello 世界\n"*20000, "A B C", "a\u200d𝄞", "<|endoftext|>", "e\u0301", "\U0001f3f3\ufe0f\u200d\U0001f308"]
cases += [''.join(rng.choices(parts,k=rng.randrange(1,110))) for _ in range(2048)]
program = """
const fs=require('node:fs');require('./src/tokenizer.js');
const count=MeterTokens.create(fs.readFileSync('data/o200k_base.tiktoken','utf8'));
console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(t=>MeterTokens.measure(t,count))));
"""
out = json.loads(subprocess.check_output(['node','-e',program],input=json.dumps(cases).encode(),cwd=root))
assert len(out)==len(cases)
for i,(s,v) in enumerate(zip(cases,out)):
    expected = dict(tokens=len(enc.encode_ordinary(s)), chars=len(s))
    assert v==expected, (i,repr(s[:180]),v,expected)
print(f'{len(cases)} / {len(cases)} match tiktoken {tiktoken.__version__} encode_ordinary and Unicode code point counts.')

