import json, sys, time, torch
from diffusers import StableDiffusionPipeline, DPMSolverMultistepScheduler
torch.set_num_threads(4)
MODEL = 'sd2-community/stable-diffusion-2-1-base'
REV = '4e63672c03103b6c636b8fb4119ba982469b2955'
pipe = StableDiffusionPipeline.from_pretrained(MODEL, revision=REV, variant='fp16', torch_dtype=torch.float32, safety_checker=None)
pipe.scheduler = DPMSolverMultistepScheduler.from_config(pipe.scheduler.config)
jobs = json.load(open(sys.argv[1]))
out = sys.argv[2]
for j in jobs:
    t = time.time()
    g = torch.Generator('cpu').manual_seed(j['seed'])
    im = pipe(j['prompt'], negative_prompt=j['negative'], width=j.get('w', 512), height=j.get('h', 768),
              num_inference_steps=j.get('steps', 28), guidance_scale=j.get('cfg', 7.5), generator=g).images[0]
    im.save(f"{out}/{j['id']}.png")
    print(j['id'], round(time.time() - t), 's', flush=True)
