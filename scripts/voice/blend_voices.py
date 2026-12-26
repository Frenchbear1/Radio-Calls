import numpy as np,os,shutil
S='/home/claude/models/kokoro-multi-lang-v1_0';D='/home/claude/models/kokoro-radio'
v=np.fromfile(S+'/voices.bin',dtype=np.float32).reshape(54,-1).copy()
print(v.shape)
B={28:((16,.5),(26,.5)),29:((18,.55),(14,.45)),30:((14,.5),(24,.5)),31:((16,.55),(18,.45)),32:((3,.5),(9,.5)),33:((2,.5),(5,.5)),34:((14,.5),(17,.5)),35:((18,.5),(25,.5)),36:((7,.5),(21,.5)),37:((16,.6),(11,.4))}
for k,m in B.items(): v[k]=sum(w*v[i] for i,w in m)
os.makedirs(D,exist_ok=True);v.tofile(D+'/voices.bin')
for f in('model.onnx','tokens.txt','espeak-ng-data','dict','lexicon-us-en.txt'):
  if not os.path.exists(D+'/'+f):os.symlink(S+'/'+f,D+'/'+f)
