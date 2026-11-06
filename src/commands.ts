import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
const base=(name:string,description:string,permission:bigint|null)=>new SlashCommandBuilder().setName(name).setDescription(description).setDefaultMemberPermissions(permission).setDMPermission(false);
export const commands=[
 base('แต้ม','ดูแต้ม เหรียญ และเวลาพูดคุยสะสม',null),
 base('ตั้งค่าอัตราแต้ม','ตั้งอัตราแต้มที่ได้รับต่อชั่วโมง',null).addNumberOption(x=>x.setName('แต้มต่อชั่วโมง').setDescription('ตั้งได้ตั้งแต่ 0 ถึง 1000 ทศนิยมไม่เกิน 3 ตำแหน่ง').setRequired(true).setMinValue(0).setMaxValue(1000)),
 ...(['ตั้งยศผู้ดูแล','ลบยศผู้ดูแล'] as const).map(name=>base(name,'จัดการยศที่ตั้งค่าบอทได้',PermissionFlagsBits.Administrator).addRoleOption(x=>x.setName('ยศ').setDescription('ยศผู้ดูแลบอท').setRequired(true))),
 base('ตั้งค่าฝากบอก','สร้างแผงฝากบอกและเลือกห้อง',null)
  .addChannelOption(x=>x.setName('ห้องปุ่ม').setDescription('ห้องสำหรับแผงปุ่ม').addChannelTypes(ChannelType.GuildText).setRequired(true))
  .addChannelOption(x=>x.setName('ห้องข้อความ').setDescription('ห้องแสดงข้อความฝากบอก').addChannelTypes(ChannelType.GuildText).setRequired(true))
  .addChannelOption(x=>x.setName('ห้องทีมงาน').setDescription('ห้อง Log ผู้ฝากบอก').addChannelTypes(ChannelType.GuildText).setRequired(true)),
 base('ตั้งค่า','ตั้งค่าห้องแจ้งเตือน',null).addChannelOption(x=>x.setName('ห้องล็อก').setDescription('ห้อง Log').addChannelTypes(ChannelType.GuildText).setRequired(true)),
 base('ตั้งยศลงโทษ','เพิ่มยศที่อนุญาตให้ลงโทษ',null).addRoleOption(x=>x.setName('ยศ').setDescription('ยศลงโทษ').setRequired(true)),
 ...(['ตั้งยศทีมงาน','ลบยศทีมงาน'] as const).map(name=>base(name,'จัดการยศทีมงานที่ใช้บอทได้',null)),
 base('ตั้งค่าห้องหมดโทษ','ตั้งห้องแจ้งโทษหมดอายุแยก',null).addChannelOption(x=>x.setName('ห้อง').setDescription('ห้องแจ้งโทษหมดอายุ').addChannelTypes(ChannelType.GuildText).setRequired(true)),
 base('รายการค้าง','ดูรายการที่ต้องตรวจสอบ',PermissionFlagsBits.Administrator),
 base('จัดการรายการค้าง','ยืนยันหรือยกเลิกรายการที่ตรวจสอบแล้ว',PermissionFlagsBits.Administrator).addStringOption(x=>x.setName('รหัส').setDescription('รหัสรายการจาก /รายการค้าง').setRequired(true)).addStringOption(x=>x.setName('ผล').setDescription('ผลการตรวจสอบ').setRequired(true).addChoices({name:'ยืนยันว่า Discord ดำเนินการแล้ว',value:'confirm'},{name:'ยกเลิกรายการ',value:'cancel'})),
 base('เรียก','ส่งหมายเรียกสมาชิก',PermissionFlagsBits.ModerateMembers).addUserOption(x=>x.setName('ผู้ใช้').setDescription('ผู้ถูกเรียก').setRequired(true)),
 base('ลงโทษ','จัดการการลงโทษ',null).addUserOption(x=>x.setName('ผู้ใช้').setDescription('สมาชิก').setRequired(true)),
 ...(['เตะ','แบน'] as const).map(name=>base(name,`${name}สมาชิก`,name==='เตะ'?PermissionFlagsBits.KickMembers:PermissionFlagsBits.BanMembers).addUserOption(x=>x.setName('ผู้ใช้').setDescription('สมาชิก').setRequired(true)).addStringOption(x=>x.setName('เหตุผล').setDescription('เหตุผล').setRequired(true).setMaxLength(500))),
 base('ประวัติ','ดูประวัติการลงโทษ',PermissionFlagsBits.ModerateMembers).addStringOption(x=>x.setName('ไอดี').setDescription('Discord user ID').setRequired(true))
];
