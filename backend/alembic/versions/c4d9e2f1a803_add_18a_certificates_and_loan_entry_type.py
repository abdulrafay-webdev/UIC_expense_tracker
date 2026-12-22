"""add_18a_certificates_and_loan_entry_type

Revision ID: c4d9e2f1a803
Revises: b8f21e4a9c01
Create Date: 2026-12-22 21:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

# revision identifiers, used by Alembic.
revision: str = 'c4d9e2f1a803'
down_revision: Union[str, None] = 'b8f21e4a9c01'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('persons', sa.Column('email', sa.String(length=255), nullable=True))
    op.add_column('persons', sa.Column('address', sa.Text(), nullable=True))
    op.add_column('persons', sa.Column('postal_code', sa.String(length=20), nullable=True))
    op.create_index(op.f('ix_persons_email'), 'persons', ['email'], unique=False)

    op.add_column(
        'loans_liabilities',
        sa.Column('entry_type', sa.String(length=16), nullable=False, server_default='LOAN'),
    )
    op.create_index(op.f('ix_loans_liabilities_entry_type'), 'loans_liabilities', ['entry_type'], unique=False)

    op.create_table(
        'certificate_issuances',
        sa.Column('id', sqlmodel.sql.sqltypes.AutoString(length=36), nullable=False),
        sa.Column('certificate_reference', sa.String(length=48), nullable=False),
        sa.Column('person_id', sqlmodel.sql.sqltypes.AutoString(length=36), nullable=False),
        sa.Column('donor_name', sa.String(length=160), nullable=False),
        sa.Column('donor_email', sa.String(length=255), nullable=True),
        sa.Column('donor_address', sa.Text(), nullable=True),
        sa.Column('donor_postal_code', sa.String(length=20), nullable=True),
        sa.Column('donation_transaction_ids', sa.Text(), nullable=False),
        sa.Column('certified_amount', sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column('donation_date_from', sa.Date(), nullable=True),
        sa.Column('donation_date_to', sa.Date(), nullable=True),
        sa.Column('payment_type', sa.String(length=32), nullable=False),
        sa.Column('donation_purpose', sa.String(length=64), nullable=False),
        sa.Column('issued_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('generated_by_id', sqlmodel.sql.sqltypes.AutoString(length=36), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['generated_by_id'], ['users.id']),
        sa.ForeignKeyConstraint(['person_id'], ['persons.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_certificate_issuances_certificate_reference'), 'certificate_issuances', ['certificate_reference'], unique=True)
    op.create_index(op.f('ix_certificate_issuances_person_id'), 'certificate_issuances', ['person_id'], unique=False)
    op.create_index(op.f('ix_certificate_issuances_issued_at'), 'certificate_issuances', ['issued_at'], unique=False)


def downgrade() -> None:
    op.drop_table('certificate_issuances')
    op.drop_index(op.f('ix_loans_liabilities_entry_type'), table_name='loans_liabilities')
    op.drop_column('loans_liabilities', 'entry_type')
    op.drop_index(op.f('ix_persons_email'), table_name='persons')
    op.drop_column('persons', 'postal_code')
    op.drop_column('persons', 'address')
    op.drop_column('persons', 'email')
