'use strict';
const ExcelJS=require('exceljs');
const MONEY='#,##0.00 "VNĐ"';
const HEADER_ROW=7;
function text(value){return value===null || value===undefined || typeof value==='object'?'':String(value);}
function number(value){
  if(value===null || value===undefined || value==='')return null;
  const result=Number(value);
  if(!Number.isFinite(result))throw Error('Giá trị số trong báo cáo không hợp lệ.');
  return result;
}
function date(value){
  if(!value)return null;
  const source=value instanceof Date?value.toISOString():String(value);
  const match=source.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T| )/);
  if(!match)throw Error('Ngày trong báo cáo không hợp lệ.');
  const result=new Date(Date.UTC(Number(match[1]),Number(match[2])-1,Number(match[3])));
  if(result.toISOString().slice(0,10)!==match[0].slice(0,10))throw Error('Ngày trong báo cáo không hợp lệ.');
  return result;
}
async function buildExcel({title,sheetName,columns,rows,filters,scope,user,summary},now=new Date()){
  const book=new ExcelJS.Workbook();book.creator='UniAssets';book.created=now;book.modified=now;
  const sheet=book.addWorksheet(sheetName,{views:[{state:'frozen',ySplit:HEADER_ROW,xSplit:2,showGridLines:false}],
    pageSetup:{paperSize:9,orientation:columns.length>7?'landscape':'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,
      printTitlesRow:`${HEADER_ROW}:${HEADER_ROW}`,horizontalCentered:true,
      margins:{left:0.25,right:0.25,top:0.4,bottom:0.4,header:0.15,footer:0.15}},
    headerFooter:{oddFooter:'&LUniAssets&CTrang &P / &N'}});
  sheet.columns=columns.map(column=>({key:column.key,width:column.min || 16}));
  const last=sheet.getColumn(columns.length).letter;
  const exportedAt=new Intl.DateTimeFormat('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Asia/Ho_Chi_Minh'}).format(now);
  [title,`Thời điểm xuất: ${exportedAt} (UTC+7) · Người xuất: ${text(user)}`,`Bộ lọc: ${filters}`,`Phạm vi quyền xuất: ${scope}`,summary].forEach((value,index)=>{
    sheet.mergeCells(index+1,1,index+1,columns.length);sheet.getCell(index+1,1).value=text(value);
  });
  sheet.getRow(HEADER_ROW).values=columns.map(column=>column.label);
  rows.forEach((source,index)=>{
    const row=sheet.addRow(columns.map(column=>column.key==='index'?index+1:
      column.type==='number'?number(source[column.key]):column.type==='date'?date(source[column.key]):text(source[column.key])));
    row.eachCell({includeEmpty:true},(cell,col)=>{
      const column=columns[col-1];
      cell.numFmt=column.type==='number'?MONEY:column.type==='date'?'dd/mm/yyyy':column.key==='index'?'0':'@';
      cell.alignment={vertical:'middle',wrapText:true,horizontal:column.type==='number'?'right':column.type==='date'||column.key==='index'?'center':'left'};
    });
  });
  const end=HEADER_ROW+rows.length;
  sheet.autoFilter=`A${HEADER_ROW}:${last}${end}`;
  const total=sheet.addRow([]);total.getCell(1).value='Tổng cộng';sheet.mergeCells(total.number,1,total.number,Math.min(3,columns.length));
  total.getCell(columns.length).value=null;
  columns.forEach((column,index)=>{if(column.type==='number'){
    const letter=sheet.getColumn(index+1).letter;
    const result=rows.reduce((sum,row)=>sum+(number(row[column.key]) ?? 0),0);
    total.getCell(index+1).value={formula:`SUM(${letter}${HEADER_ROW+1}:${letter}${end})`,result};
    total.getCell(index+1).numFmt=MONEY;
  }});
  sheet.eachRow({includeEmpty:true},(row,rowNumber)=>{
    row.eachCell({includeEmpty:true},(cell,col)=>{
      cell.font={name:'Arial',size:10,color:{argb:'FF24344B'}};
      if(rowNumber>=HEADER_ROW){
        cell.border={top:{style:'thin',color:{argb:'FFDCE3EE'}},bottom:{style:'thin',color:{argb:'FFDCE3EE'}},left:{style:'thin',color:{argb:'FFDCE3EE'}},right:{style:'thin',color:{argb:'FFDCE3EE'}}};
        if(rowNumber===HEADER_ROW){cell.font={name:'Arial',size:10,bold:true,color:{argb:'FFFFFFFF'}};cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF2864EA'}};cell.alignment={vertical:'middle',horizontal:'center',wrapText:true};}
        else if(rowNumber===total.number){cell.font.bold=true;cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE8F0FF'}};cell.alignment={...cell.alignment,vertical:'middle',wrapText:true};}
        else if(rowNumber%2===0)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF5F8FE'}};
      }
    });
  });
  sheet.getCell('A1').font={name:'Arial',size:18,bold:true,color:{argb:'FF18365A'}};sheet.getRow(1).height=32;
  for(let n=2;n<=5;n++){sheet.getCell(n,1).alignment={wrapText:true,vertical:'middle'};sheet.getRow(n).height=n===3||n===4?42:28;}
  sheet.getRow(HEADER_ROW).height=34;total.height=30;
  columns.forEach((column,index)=>{
    const longest=rows.reduce((longest,row)=>Math.max(longest,column.type==='number'?22:column.type==='date'?12:
      text(row[column.key]).split(/\r?\n/).reduce((length,line)=>Math.max(length,line.length),0)),column.label.length);
    sheet.getColumn(index+1).width=Math.max(column.min || 12,Math.min(column.max || 44,longest+3));
  });
  for(let n=HEADER_ROW+1;n<=end;n++){
    const row=sheet.getRow(n);
    const lines=columns.map((column,index)=>{
      if(column.type)return 1;
      const value=text(rows[n-HEADER_ROW-1][column.key]);
      return value.split(/\r?\n/).reduce((sum,line)=>sum+Math.max(1,Math.ceil(line.length/Math.max(5,sheet.getColumn(index+1).width-3))),0);
    });
    row.height=Math.min(300,Math.max(28,Math.max(...lines)*15+8));
  }
  sheet.pageSetup.printArea=`A1:${last}${total.number}`;
  return Buffer.from(await book.xlsx.writeBuffer());
}
module.exports={buildExcel,text,date,number,HEADER_ROW};
