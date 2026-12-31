// Timers driving waves pause with the settings panel, unlike loading and UI timers.
export function createPausableScheduler({now=()=>performance.now(),setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id)}={}) {
  const tasks=new Map();let paused=false,nextId=0;
  function arm(id,task){task.deadline=now()+task.remaining;task.timer=setTimer(()=>{tasks.delete(id);task.fn()},task.remaining)}
  return {
    set(fn,delay){const id=++nextId,task={fn,remaining:Math.max(0,delay),timer:null,deadline:0};tasks.set(id,task);if(!paused)arm(id,task);return id},
    clear(id){const task=tasks.get(id);if(!task)return;if(task.timer!==null)clearTimer(task.timer);tasks.delete(id)},
    pause(){if(paused)return;paused=true;for(const task of tasks.values()){task.remaining=Math.max(0,task.deadline-now());if(task.timer!==null)clearTimer(task.timer);task.timer=null}},
    resume(){if(!paused)return;paused=false;for(const [id,task] of tasks)arm(id,task)}
  };
}
