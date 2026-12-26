# Edits a reference picture from words with FLUX.2 klein 4B (Apache-2.0) on the CPU. usage: gen.py jobs.json
# jobs: [{ "out": "x.png", "ref": ["a.png"], "size": [1344, 752], "seed": 1, "prompt": "…" }]
import sys, json, time, gc, os, hashlib, torch
from PIL import Image
from diffusers import Flux2KleinPipeline
torch.set_num_threads(4); torch.set_grad_enabled(False); dt = torch.bfloat16
jobs = [j for j in json.load(open(sys.argv[1])) if not os.path.exists(j['out'])]
if not jobs: sys.exit()
os.makedirs('emb', exist_ok=True); key = lambda p: 'emb/' + hashlib.md5(p.encode()).hexdigest() + '.pt'
todo = [j['prompt'] for j in jobs if not os.path.exists(key(j['prompt']))]; t = time.time()
if todo:
    p = Flux2KleinPipeline.from_pretrained('m', transformer=None, vae=None, torch_dtype=dt)
    for q in todo: e = p.encode_prompt(prompt=q, device='cpu'); torch.save(e[0].clone(), key(q))
    del p, e; gc.collect(); print('words', round(time.time() - t), 's', flush=True)
p = Flux2KleinPipeline.from_pretrained('m', text_encoder=None, tokenizer=None, torch_dtype=dt)
for j in jobs:
    t = time.time(); w, h = j['size']; ref = [Image.open(r).convert('RGB') for r in j.get('ref', [])] or None
    im = p(image=ref, prompt_embeds=torch.load(key(j['prompt'])), width=w, height=h, num_inference_steps=j.get('steps', 4), generator=torch.Generator('cpu').manual_seed(j.get('seed', 1))).images[0]
    im.save(j['out']); print(j['out'], round(time.time() - t), 's', flush=True)
