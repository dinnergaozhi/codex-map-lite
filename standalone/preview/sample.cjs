'use strict'
const {build} = require('../../desktop/graph.js')
const sample = () => ({sessions:build(['项目首页设计','地图交互方案','侧栏优化','侧栏优化'].map((title,index)=>({
  id:'s'+index, title, group:'设计工作区',
  turns:['如何切换地图和对话？','怎么找到之前的提问？','如何展开这一轮的详情？','整理一下验收步骤'].map((question,i)=>({
    id:'t'+i,question,answer:[
      '点击右上角的会话地图，查看当前会话。再次点击对话，可回到原本的聊天位置。',
      '按 Ctrl + K，搜索提问或回答。选择搜索结果后，地图会定位到相关轮次。',
      '点击卡片，右侧会展开完整问答。点击右上角的关闭按钮，返回完整画布。',
      '确认左栏保持可用，切换视图时保留草稿，拖动窗口边缘时地图跟随调整。'
    ][i],time:1798513800+i*300,stats:{tools:i+1},status:'completed'
  }))
})))})

module.exports = sample
