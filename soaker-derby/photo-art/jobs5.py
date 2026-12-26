# jobs5.py: Sleeping Bear's counter had become two stumps, and white sails were lost on a white wall
import json; J = {j['out']: j for j in json.load(open('jobs4.json'))}; O = []
for k, a, b in (('bear', 'The wall panel is stacked round brown pine logs of a cabin wall. The counter is a split log bench with pine needles.', 'The wall panel is one even row of upright brown cabin planks from the left edge to the right edge. The counter is one long straight flat plank tabletop of honey-brown wood running across the whole bottom of the picture, with a few pine needles on it, exactly as in the first photograph.'), ('mill', 'The wall panel is a plain trimmed green hedge wall.', 'The wall panel is one even row of upright boards painted deep leaf green, from the left edge to the right edge.')):
    j = J[f'out/s_{k}.png']; assert a in j['prompt']
    for s in ((1, 2) if k == 'bear' else (1,)): O.append(dict(j, out=f'out/s_{k}_{s}.png', seed=s, prompt=j['prompt'].replace(a, b)))
json.dump(O, open('jobs5.json', 'w')); print(len(O))
