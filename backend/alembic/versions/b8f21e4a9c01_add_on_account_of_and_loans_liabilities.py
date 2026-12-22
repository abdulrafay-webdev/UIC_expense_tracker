"""add_on_account_of_and_loans_liabilities

Revision ID: b8f21e4a9c01
Revises: cf7ad4bd569f
Create Date: 2026-12-22 21:25:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

# revision identifiers, used by Alembic.
revision: str = 'b8f21e4a9c01'
down_revision: Union[str, None] = 'cf7ad4bd569f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'income_transactions',
        sa.Column('on_account_of', sa.String(length=160), nullable=True),
    )

    op.create_table(
        'loans_liabilities',
        sa.Column('id', sqlmodel.sql.sqltypes.AutoString(length=36), nullable=False),
        sa.Column('reference_code', sa.String(length=40), nullable=False),
        sa.Column('lender_name', sa.String(length=160), nullable=False),
        sa.Column('lender_phone', sa.String(length=40), nullable=True),
        sa.Column('amount', sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column('paid_amount', sa.Numeric(precision=14, scale=2), nullable=False, server_default='0.00'),
        sa.Column('payment_method', sa.String(length=16), nullable=False),
        sa.Column('taken_date', sa.Date(), nullable=False),
        sa.Column('due_date', sa.Date(), nullable=True),
        sa.Column('status', sa.String(length=16), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('created_by_id', sqlmodel.sql.sqltypes.AutoString(length=36), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint('amount > 0', name='ck_loan_amount_positive'),
        sa.CheckConstraint('paid_amount >= 0', name='ck_loan_paid_non_negative'),
        sa.ForeignKeyConstraint(['created_by_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_loans_liabilities_reference_code'), 'loans_liabilities', ['reference_code'], unique=True)
    op.create_index(op.f('ix_loans_liabilities_lender_name'), 'loans_liabilities', ['lender_name'], unique=False)
    op.create_index(op.f('ix_loans_liabilities_taken_date'), 'loans_liabilities', ['taken_date'], unique=False)
    op.create_index(op.f('ix_loans_liabilities_due_date'), 'loans_liabilities', ['due_date'], unique=False)
    op.create_index(op.f('ix_loans_liabilities_status'), 'loans_liabilities', ['status'], unique=False)

    op.create_table(
        'loan_repayments',
        sa.Column('id', sqlmodel.sql.sqltypes.AutoString(length=36), nullable=False),
        sa.Column('reference_code', sa.String(length=40), nullable=False),
        sa.Column('loan_id', sqlmodel.sql.sqltypes.AutoString(length=36), nullable=False),
        sa.Column('amount', sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column('payment_method', sa.String(length=16), nullable=False),
        sa.Column('payment_date', sa.Date(), nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_by_id', sqlmodel.sql.sqltypes.AutoString(length=36), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint('amount > 0', name='ck_loan_repayment_amount_positive'),
        sa.ForeignKeyConstraint(['created_by_id'], ['users.id']),
        sa.ForeignKeyConstraint(['loan_id'], ['loans_liabilities.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_loan_repayments_reference_code'), 'loan_repayments', ['reference_code'], unique=True)
    op.create_index(op.f('ix_loan_repayments_loan_id'), 'loan_repayments', ['loan_id'], unique=False)
    op.create_index(op.f('ix_loan_repayments_payment_date'), 'loan_repayments', ['payment_date'], unique=False)


def downgrade() -> None:
    op.drop_table('loan_repayments')
    op.drop_table('loans_liabilities')
    op.drop_column('income_transactions', 'on_account_of')
