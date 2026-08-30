import React from 'react';
import { PipelineNodeState } from '../types';
import { WorkflowNode } from './WorkflowNode';

interface WorkflowCanvasProps {
  nodes: PipelineNodeState[];
}

export const WorkflowCanvas: React.FC<WorkflowCanvasProps> = ({ nodes }) => {
  return (
    <div className="p-3.5 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/70">
      <div className="flex items-center justify-between gap-1 px-1">
        {nodes.map((node, index) => (
          <WorkflowNode
            key={node.stage}
            node={node}
            isLast={index === nodes.length - 1}
          />
        ))}
      </div>
    </div>
  );
};
